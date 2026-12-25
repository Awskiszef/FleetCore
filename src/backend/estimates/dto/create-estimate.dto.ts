import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsDateString,
  IsArray,
  ArrayMinSize,
  ValidateNested,
  IsNumber,
  IsInt,
  Min,
  Max,
  IsEnum,
} from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { EstimateItemType } from '@prisma/client';

const trimOrUndefined = ({ value }: { value: unknown }) => {
  if (typeof value !== 'string') return value;
  const trimmed = value.trim();
  return trimmed === '' ? undefined : trimmed;
};

export class CreateEstimateItemDto {
  @IsEnum(EstimateItemType, {
    message: 'Nieprawidłowy typ pozycji kosztorysu.',
  })
  type: EstimateItemType;

  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @IsNotEmpty({ message: 'Nazwa pozycji kosztorysu jest wymagana.' })
  name: string;

  @Type(() => Number)
  @IsInt({ message: 'Ilość musi być liczbą całkowitą.' })
  @Min(1, { message: 'Ilość musi wynosić co najmniej 1.' })
  quantity: number;

  @Type(() => Number)
  @IsNumber({}, { message: 'Cena netto musi być liczbą.' })
  @Min(0, { message: 'Cena netto nie może być ujemna.' })
  unitPrice: number;

  @Type(() => Number)
  @IsNumber({}, { message: 'Stawka VAT musi być liczbą.' })
  @Min(0)
  @Max(100)
  @IsOptional()
  taxRate?: number;
}

export class CreateEstimateDto {
  @IsString()
  @IsNotEmpty({ message: 'Identyfikator zlecenia jest wymagany.' })
  repairOrderId: string;

  @Transform(trimOrUndefined)
  @IsDateString({}, { message: 'Nieprawidłowa data ważności kosztorysu.' })
  @IsOptional()
  validUntil?: string;

  @Transform(trimOrUndefined)
  @IsString()
  @IsOptional()
  notes?: string;

  @IsArray()
  @ArrayMinSize(1, {
    message: 'Kosztorys musi zawierać co najmniej jedną pozycję.',
  })
  @ValidateNested({ each: true })
  @Type(() => CreateEstimateItemDto)
  items: CreateEstimateItemDto[];
}
