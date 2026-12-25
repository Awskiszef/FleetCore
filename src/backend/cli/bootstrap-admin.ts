import { NestFactory } from '@nestjs/core';
import { AppModule } from '../app.module';
import * as bcrypt from 'bcrypt';
import * as readline from 'readline';
import { PrismaService } from '../prisma/prisma.service';

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout,
});

const question = (query: string): Promise<string> =>
  new Promise((resolve) => rl.question(query, resolve));

async function readPasswordFromStdin(): Promise<string> {
  if (process.env.ADMIN_PASSWORD) {
    return process.env.ADMIN_PASSWORD;
  }
  if (!process.stdin.isTTY) {
    const chunks: Buffer[] = [];
    for await (const chunk of process.stdin) {
      chunks.push(
        Buffer.isBuffer(chunk)
          ? chunk
          : Buffer.from(typeof chunk === 'string' ? chunk : new Uint8Array()),
      );
    }
    return Buffer.concat(chunks).toString('utf8').trim();
  }
  return question('Wpisz hasło administratora: ');
}

async function bootstrap() {
  const app = await NestFactory.createApplicationContext(AppModule);
  const prismaService = app.get(PrismaService);

  try {
    if (process.argv[3]) {
      console.error(
        'Hasło nie może być przekazywane jako argument CLI. Użyj zmiennej ADMIN_PASSWORD albo wpisz je na stdin.',
      );
      process.exit(1);
    }

    const email =
      process.env.ADMIN_EMAIL ||
      process.argv[2] ||
      (await question('Wpisz email administratora: '));
    const password = await readPasswordFromStdin();

    if (!email || !password) {
      console.error('Email i hasło są wymagane.');
      process.exit(1);
    }

    if (password.length < 12) {
      console.error('Hasło administratora musi mieć co najmniej 12 znaków.');
      process.exit(1);
    }

    const existingUser = await prismaService.user.findUnique({
      where: { email },
    });
    if (existingUser) {
      console.error('Użytkownik o podanym adresie email już istnieje.');
      process.exit(1);
    }

    const passwordHash = await bcrypt.hash(password, 12);
    await prismaService.user.create({
      data: {
        email,
        passwordHash,
        fullName: 'Administrator',
        role: 'OWNER',
        mustChangePassword: true,
      },
    });

    console.log(
      `Administrator ${email} utworzony pomyślnie. Przy pierwszym logowaniu zostaniesz poproszony o zmianę hasła.`,
    );
  } catch (error) {
    console.error('Wystąpił błąd:', error);
    process.exitCode = 1;
  } finally {
    rl.close();
    await app.close();
  }
}

void bootstrap();
