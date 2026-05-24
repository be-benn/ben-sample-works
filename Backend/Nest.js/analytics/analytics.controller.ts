import { Controller, Get, Query, Req, UseGuards } from '@nestjs/common';
import { AnalyticsService } from './analytics.service';
import { JwtUserAuthGuard } from 'src/guards/jwt-auth.guard';
import { PermissionGuard } from 'src/guards/permission.guard';

@Controller('analytics')
@UseGuards(JwtUserAuthGuard, PermissionGuard)
export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  @Get('admin/financial')
  getAdminFinancial(@Req() req: Request, @Query() q: { start: string; end: string }) {
    const branchId: string = (req as any)['isPrimary'];
    return this.analyticsService.getAdminFinancial(branchId, q.start, q.end);
  }

  @Get('admin/appointments-patients')
  getAdminAppointmentsPatients(@Req() req: Request, @Query() q: { start: string; end: string }) {
    const branchId: string = (req as any)['isPrimary'];
    return this.analyticsService.getAdminAppointmentsPatients(branchId, q.start, q.end);
  }

  @Get('admin/branches')
  getAdminBranches(@Req() req: Request, @Query() q: { start: string; end: string }) {
    const branchId: string = (req as any)['isPrimary'];
    return this.analyticsService.getAdminBranches(branchId, q.start, q.end);
  }

  @Get('admin/inventory-alerts')
  getAdminInventoryAlerts(@Req() req: Request) {
    const branchId: string = (req as any)['isPrimary'];
    return this.analyticsService.getAdminInventoryAlerts(branchId);
  }

  @Get('admin/reviews')
  getAdminReviews(@Req() req: Request, @Query() q: { start: string; end: string }) {
    const branchId: string = (req as any)['isPrimary'];
    return this.analyticsService.getAdminReviews(branchId, q.start, q.end);
  }

  @Get('doctor/overview')
  getDoctorOverview(@Req() req: Request, @Query() q: any) {
    const branchId: string = (req as any)['isPrimary'];
    const user = (req as any)['user'];
    const doctorId = (user?.admin === 'ADMIN') ? (q.doctorId || null) : (req as any)['userId'];
    return this.analyticsService.getDoctorOverview(branchId, doctorId, q.start, q.end, q);
  }

  @Get('doctor/charts')
  getDoctorCharts(@Req() req: Request, @Query() q: { year?: string; start?: string; end?: string; doctorId?: string }) {
    const branchId: string = (req as any)['isPrimary'];
    const user = (req as any)['user'];
    const doctorId = (user?.admin === 'ADMIN') ? (q.doctorId || null) : (req as any)['userId'];
    const year = parseInt(q.year || '') || new Date().getFullYear();
    return this.analyticsService.getDoctorCharts(branchId, doctorId, year, q.start, q.end);
  }

  @Get('nurse/overview')
  getNurseOverview(@Req() req: Request, @Query() q: any) {
    const branchId: string = (req as any)['isPrimary'];
    return this.analyticsService.getNurseOverview(branchId, q.start, q.end, q);
  }
}
