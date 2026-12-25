import { Transform } from 'class-transformer';
import { IsString, IsOptional, IsInt, Min, Max } from 'class-validator';

const toOptionalInt = ({ value }: { value: unknown }) => {
  if (value === '' || value === null || value === undefined) {
    return undefined;
  }
  return typeof value === 'number' ? value : Number(value);
};

export class CreateIntakeDto {
  @IsString()
  repairOrderId: string;

  @Transform(toOptionalInt)
  @IsInt()
  @Min(0)
  @IsOptional()
  mileage?: number;

  @Transform(toOptionalInt)
  @IsInt()
  @Min(0)
  @Max(100)
  @IsOptional()
  fuelLevel?: number;

  @IsString()
  @IsOptional()
  damages?: string;

  @IsString()
  @IsOptional()
  equipment?: string;

  @IsString()
  @IsOptional()
  signatureUrl?: string;
}
