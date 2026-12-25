import { IsIn } from 'class-validator';

export class UpdateInvoiceStatusDto {
  @IsIn(['draft', 'printed', 'paid'])
  status: 'draft' | 'printed' | 'paid';
}
