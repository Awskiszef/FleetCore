import { IsIn, IsOptional } from 'class-validator';

export class CreateInvoiceDto {
  @IsOptional()
  @IsIn(['draft', 'printed', 'paid'])
  status?: 'draft' | 'printed' | 'paid';
}
