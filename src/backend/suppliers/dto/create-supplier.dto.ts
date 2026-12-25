import { IsString, IsOptional, IsEmail } from 'class-validator';
import { AddressDto } from '../../common/dto/address.dto';

export class CreateSupplierDto extends AddressDto {
  @IsString()
  name: string;

  @IsString()
  @IsOptional()
  contactName?: string;

  @IsEmail()
  @IsOptional()
  email?: string;

  @IsString()
  @IsOptional()
  phone?: string;

  @IsString()
  @IsOptional()
  nip?: string;

  @IsString()
  @IsOptional()
  notes?: string;
}
