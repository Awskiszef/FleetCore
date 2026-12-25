import { IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class ChangePasswordDto {
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  oldPassword: string;

  @IsString()
  @MinLength(12)
  @MaxLength(128)
  @Matches(/\S+/, {
    message: 'Hasło nie może składać się wyłącznie ze spacji.',
  })
  newPassword: string;
}
