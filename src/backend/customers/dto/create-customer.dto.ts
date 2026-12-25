import { IsString, IsOptional, IsEmail } from 'class-validator';
import { AddressDto } from '../../common/dto/address.dto';

export class CreateCustomerDto extends AddressDto {
  @IsString()
  fullName: string;

  @IsString()
  @IsOptional()
  firstName?: string;

  @IsString()
  @IsOptional()
  lastName?: string;

  @IsString()
  @IsOptional()
  companyName?: string;

  @IsString()
  @IsOptional()
  phone?: string;

  @IsEmail()
  @IsOptional()
  email?: string;

  @IsString()
  @IsOptional()
  nip?: string;

  @IsString()
  @IsOptional()
  notes?: string;
}
