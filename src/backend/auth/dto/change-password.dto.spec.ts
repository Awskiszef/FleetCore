import { validate } from 'class-validator';
import { ChangePasswordDto } from './change-password.dto';
import { ResetPasswordDto } from '../../users/dto/reset-password.dto';

describe('Password DTO validation', () => {
  it('odrzuca zbyt krótkie nowe hasło', async () => {
    const dto = new ChangePasswordDto();
    dto.oldPassword = 'old-password';
    dto.newPassword = 'short';
    const errors = await validate(dto);
    expect(errors.some((error) => error.property === 'newPassword')).toBe(true);
  });

  it('akceptuje hasło o długości co najmniej 12 znaków', async () => {
    const dto = new ChangePasswordDto();
    dto.oldPassword = 'old-password';
    dto.newPassword = 'correct-horse';
    const errors = await validate(dto);
    expect(errors).toHaveLength(0);
  });

  it('wymaga hasła tymczasowego przy resecie', async () => {
    const dto = new ResetPasswordDto();
    const errors = await validate(dto);
    expect(errors.some((error) => error.property === 'temporaryPassword')).toBe(
      true,
    );
  });
});
