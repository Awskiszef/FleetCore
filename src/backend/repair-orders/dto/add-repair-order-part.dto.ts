import { Type } from 'class-transformer';
import { IsInt, IsString, Min } from 'class-validator';

export class AddRepairOrderPartDto {
  @IsString()
  partId: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  quantity: number;
}
