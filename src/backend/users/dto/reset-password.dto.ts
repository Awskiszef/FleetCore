import {
  IsBoolean,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class ResetPasswordDto {
  @IsString()
  @MinLength(12)
  @MaxLength(128)
  @Matches(/\S+/, {
    message: 'Hasło nie może składać się wyłącznie ze spacji.',
  })
  temporaryPassword: string;

  @IsBoolean()
  @IsOptional()
  mustChangePassword?: boolean;
}
