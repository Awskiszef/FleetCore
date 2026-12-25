import { IsOptional, IsString } from 'class-validator';

export class UpdateSettingsDto {
  @IsOptional()
  @IsString()
  companyName?: string;

  @IsOptional()
  @IsString()
  companyNip?: string;

  @IsOptional()
  @IsString()
  companyCity?: string;

  @IsOptional()
  @IsString()
  companyStreet?: string;

  @IsOptional()
  @IsString()
  companyPostalCode?: string;

  @IsOptional()
  @IsString()
  companyCountry?: string;

  @IsOptional()
  @IsString()
  companyEmail?: string;

  @IsOptional()
  @IsString()
  companyPhone?: string;

  @IsOptional()
  @IsString()
  infaktApiKey?: string;

  @IsOptional()
  @IsString()
  infaktVatRate?: string;

  @IsOptional()
  @IsString()
  infaktVatExemptionReason?: string;

  @IsOptional()
  @IsString()
  infaktFlatRate?: string;

  @IsOptional()
  @IsString()
  vincarioApiKey?: string;

  @IsOptional()
  @IsString()
  vincarioApiSecret?: string;

  @IsOptional()
  @IsString()
  gusApiKey?: string;

  @IsOptional()
  @IsString()
  twilioAccountSid?: string;

  @IsOptional()
  @IsString()
  twilioAuthToken?: string;

  @IsOptional()
  @IsString()
  twilioPhoneNumber?: string;

  @IsOptional()
  @IsString()
  resendApiKey?: string;
}
