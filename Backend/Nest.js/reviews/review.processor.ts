import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { ReviewService } from './review.service';

@Processor('review')
export class ReviewProcessor extends WorkerHost {
    private readonly logger = new Logger(ReviewProcessor.name);

    constructor(private readonly reviewService: ReviewService) {
        super();
    }

    async process(job: Job<any>): Promise<any> {
        switch (job.name) {
            case 'send-review':
                return this.processReview(job);
            // case 'send-owner-alert':
            //     return this.processOwnerAlert(job);
            default:
                this.logger.warn(`Unknown job name: ${job.name}`);
        }
    }

    private async processReview(job: Job<any>) {
        this.logger.log(`Processing review job ${job.id} for patient ${job.data.patientId}`);
        const { patientId, branchId, clinicId, patientName, patientPhone, treatmentId } = job.data;
        try {
            await this.reviewService.processReviewRequest(
                patientId,
                branchId,
                clinicId,
                patientName,
                patientPhone,
                treatmentId,
            );
            this.logger.log(`Successfully processed review job ${job.id}`);
        } catch (error) {
            this.logger.error(`Failed to process review job ${job.id}: ${error.message}`);
            throw error;
        }
    }

    // private async processOwnerAlert(job: Job<any>) {
    //     this.logger.log(`Processing owner alert job ${job.id} for review ${job.data.reviewId}`);
    //     const { reviewId } = job.data;
    //     try {
    //         await this.reviewService.processOwnerAlert(reviewId);
    //         this.logger.log(`Successfully processed owner alert job ${job.id}`);
    //     } catch (error) {
    //         this.logger.error(`Failed to process owner alert job ${job.id}: ${error.message}`);
    //         throw error;
    //     }
    // }
}
