import {
  Controller,
  Get,
  Post,
  Body,
  Delete,
  Param,
  Query,
  Request,
  ForbiddenException,
} from '@nestjs/common';
import { UsersService } from './users.service';
import { Roles } from '../auth/roles.decorator';
import { CreateUserDto } from './dto/create-user.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { PaginationQueryDto } from '../common/dto/pagination-query.dto';
import type { AuthenticatedRequest } from '../auth/authenticated-request';

@Controller('users')
@Roles('OWNER', 'ADMIN')
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @Get()
  async findAll(@Query() query: PaginationQueryDto) {
    return this.usersService.findAll(query);
  }

  @Post()
  @Roles('OWNER', 'ADMIN')
  create(
    @Body() createUserDto: CreateUserDto,
    @Request() req: AuthenticatedRequest,
  ) {
    if (req.user?.role === 'ADMIN' && createUserDto.role === 'OWNER') {
      throw new ForbiddenException('Admin nie może tworzyć właścicieli');
    }
    return this.usersService.create(createUserDto);
  }

  @Post(':id/reset-password')
  @Roles('OWNER', 'ADMIN')
  async resetPassword(
    @Param('id') id: string,
    @Body() body: ResetPasswordDto,
    @Request() req: AuthenticatedRequest,
  ) {
    return this.usersService.resetPassword(
      id,
      body.temporaryPassword,
      req.user ? { id: req.user.sub, role: String(req.user.role) } : undefined,
    );
  }

  @Delete(':id')
  @Roles('OWNER', 'ADMIN')
  async delete(@Param('id') id: string, @Request() req: AuthenticatedRequest) {
    return this.usersService.delete(
      id,
      req.user ? { id: req.user.sub, role: String(req.user.role) } : undefined,
    );
  }
}
