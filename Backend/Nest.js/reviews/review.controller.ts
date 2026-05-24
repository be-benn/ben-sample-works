import { Controller, Post, Body, Get, Query, Patch, Param, Delete, UseGuards } from '@nestjs/common';
import { ReviewService } from './review.service';
import { ReviewRating, ResolutionStatus, Review } from './review.schema';
import { PermissionGuard } from 'src/guards/permission.guard';
import { JwtUserAuthGuard } from 'src/guards/jwt-auth.guard';
import { Public } from 'src/decorators/public.decorator';

@Controller('reviews')
@UseGuards(JwtUserAuthGuard, PermissionGuard)
export class ReviewController {
    constructor(private readonly reviewService: ReviewService) { }

    @Post('rating')
    async saveRating(@Body() payload: { reviewId: string; rating: ReviewRating }) {
        return this.reviewService.saveRating(payload.reviewId, payload.rating);
    }

    @Post('feedback')
    async saveFeedback(@Body() payload: { reviewId: string; feedback: string }) {
        return this.reviewService.saveFeedback(payload.reviewId, payload.feedback);
    }

    @Post('callback')
    async handleCallback(
        @Body() payload: { reviewId: string; rating?: ReviewRating; feedback?: string },
    ) {
        return this.reviewService.handleCallback(payload);
    }

    @Public()
    @Post('flowflex-webhook')
    async handleWebhook(
        @Body() payload: { reviewId: string; rating?: ReviewRating; feedback?: string, reviewLink?: string },
    ) {
        return this.reviewService.handleWebhookCallback(payload);
    }

    @Get('dashboard')
    async getDashboardData(
        @Query('branchId') branchId: string,
        @Query('clinicId') clinicId: string,
        @Query('start') start: string,
        @Query('end') end: string,
        @Query('resolutionStatus') resolutionStatus?: ResolutionStatus,
    ) {
        return this.reviewService.getDashboardData({ branchId, clinicId, start, end, resolutionStatus });
    }

    @Get('stats')
    async getStats(@Query() query: any) {
        return this.reviewService.getDashboardStats(query);
    }

    @Patch(':id/status')
    async updateResolutionStatus(
        @Param('id') id: string,
        @Body('status') status: ResolutionStatus,
    ) {
        return this.reviewService.updateResolutionStatus(id, status);
    }

    @Delete(':id')
    async deleteReview(@Param('id') id: string) {
        return this.reviewService.deleteReview(id);
    }

    @Patch(':id')
    async updateReview(
        @Param('id') id: string,
        @Body() updateData: Partial<Review>,
    ) {
        return this.reviewService.updateReview(id, updateData);
    }

    @Get('messages-sent')
    async getMessagesSent(
        @Query('clinicId') clinicId: string,
        @Query('branchId') branchId?: string,
        @Query('start') start?: string,
        @Query('end') end?: string,
        @Query('page') page: number = 1,
        @Query('limit') limit: number = 10,
    ) {
        return this.reviewService.getMessagesSent({ clinicId, branchId, start, end, page, limit });
    }
}