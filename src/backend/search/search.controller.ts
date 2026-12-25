import { Controller, Get, Query, Request } from '@nestjs/common';
import type { Request as ExpressRequest } from 'express';
import { SearchService } from './search.service';

@Controller('search')
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get()
  search(
    @Query('q') q: string,
    @Request() req: ExpressRequest & { user?: { role?: string; sub?: string } },
  ) {
    return this.searchService.search(q, req.user?.role, req.user?.sub);
  }
}
