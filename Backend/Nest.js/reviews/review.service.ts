import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Review, ReviewDocument, ReviewRating, ReviewStatus, ResolutionStatus } from './review.schema';
import { FlowFlexService, FlowFlexTriggerTopics } from 'src/flowfelx/flowflex.service';
import { Branch, BranchDocument } from 'src/branches/branches.schema';
import { Patient, PatientDocument } from 'src/patient/patient.schema';
import { Clinic, ClinicDocument } from 'src/clinic/clinic.schema';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { WalletService } from 'src/wallet/wallet.service';
import { NotificationLog, NotificationLogDocument, NotificationStatus } from 'src/notification/schemas/notification.schema';

@Injectable()
export class ReviewService {
    private readonly logger = new Logger(ReviewService.name);
    private readonly REVIEW_COST = 0.6;
    private readonly ALERT_COST = 0.2;

    constructor(
        @InjectModel(Review.name) private reviewModel: Model<ReviewDocument>,
        @InjectModel(Branch.name) private branchModel: Model<BranchDocument>,
        @InjectModel(Patient.name) private patientModel: Model<PatientDocument>,
        @InjectModel(Clinic.name) private clinicModel: Model<ClinicDocument>,
        @InjectModel(NotificationLog.name) private notificationLogModel: Model<NotificationLogDocument>,
        private readonly flowFlexService: FlowFlexService,
        private readonly walletService: WalletService,
        @InjectQueue('review') private readonly reviewQueue: Queue,
    ) { }

    async sendReviewRequest(patientId: string, branchId: string, clinicId: string, patientName: string, patientPhone: string, treatmentId: string) {
        try {
            this.logger.log(`[Review] sendReviewRequest CALLED — patient:${patientId} clinic:${clinicId}`);
            await this.reviewQueue.add('send-review', {
                patientId,
                branchId,
                clinicId,
                patientName,
                patientPhone,
                treatmentId,
            });
        } catch (error) {
            this.logger.error(`Error enqueuing review request: ${error.message}`);
        }
    }

    async processReviewRequest(patientId: string, branchId: string, clinicId: string, patientName: string, patientPhone: string, treatmentId: string) {
        try {
            this.logger.log(`[Review] processReviewRequest START — patient:${patientId} branch:${branchId} clinic:${clinicId}`);

            const clinic = await this.clinicModel.findById(clinicId);
            if (!clinic) {
                this.logger.error(`[Review] EXIT: Clinic not found: ${clinicId}`);
                return;
            }

            const notificationSettings = clinic.notificationSettings;
            this.logger.log(`[Review] googleReviewCollection = ${notificationSettings?.googleReviewCollection}`);

            if (!notificationSettings?.googleReviewCollection) {
                this.logger.log(`[Review] EXIT: googleReviewCollection is false for clinic ${clinicId}. Skipping.`);
                return;
            }

            const [patient, branch] = await Promise.all([
                this.patientModel.findById(patientId),
                this.branchModel.findById(branchId),
            ]);

            if (!patient || !branch) {
                this.logger.error(`[Review] EXIT: Patient or Branch not found — patient:${patientId} (found:${!!patient}), branch:${branchId} (found:${!!branch})`);
                return;
            }
            this.logger.log(`[Review] Patient "${patient.patientName}" and branch "${branch.branch}" found.`);

            const sentMultiple = branch.commonSettings?.sentMultipleReviewRequest;

            // 1. Try to find a PENDING review for this patient, branch, and clinic
            const pendingReview = await this.reviewModel.findOne({
                patientId: new Types.ObjectId(patientId),
                branchId: new Types.ObjectId(branchId),
                clinicId: new Types.ObjectId(clinicId),
                reviewStatus: ReviewStatus.PENDING,
            });

            this.logger.log(`[Review] sentMultipleReviewRequest = ${sentMultiple}, pendingReview found = ${!!pendingReview}`);

            if (pendingReview) {
                this.logger.log(`[Review] Found pending review ${pendingReview._id}. Will update sentAt.`);
            } else if (!sentMultiple) {
                // If no pending exists AND sentMultiple is false, check if ANY review exists
                const anyReviewExists = await this.reviewModel.findOne({
                    patientId: new Types.ObjectId(patientId),
                    branchId: new Types.ObjectId(branchId),
                    clinicId: new Types.ObjectId(clinicId),
                });

                if (anyReviewExists) {
                    this.logger.log(`[Review] EXIT: Review ${anyReviewExists._id} already exists for patient ${patientId} and sentMultiple=false. Skipping.`);
                    return;
                }
            }

            // Check if google review link has already been sent successfully in ANY previous review for this branch/patient
            const googleLinkAlreadySentReview = await this.reviewModel.findOne({
                patientId: new Types.ObjectId(patientId),
                branchId: new Types.ObjectId(branchId),
                googleReviewLinkSent: true,
            });

            const shouldSendGoogleLink = !googleLinkAlreadySentReview && !!branch.googleReviewLink;

            let review = pendingReview;
            if (!review) {
                review = await this.reviewModel.create({
                    patientId: new Types.ObjectId(patientId),
                    branchId: new Types.ObjectId(branchId),
                    clinicId: new Types.ObjectId(clinicId),
                    reviewStatus: ReviewStatus.PENDING,
                    patientName,
                    patientPhone,
                    sentAt: new Date(),
                    googleReviewLinkSent: false,
                    linkSentInRequest: shouldSendGoogleLink,
                });
            } else {
                review.sentAt = new Date();
                review.linkSentInRequest = shouldSendGoogleLink;
                await review.save();
            }

            const payload = {
                delay: '0',
                destinationNumber: `+91 ${patient.phone}`, // Ensure format matches flowflex requirement
                patientName: patient.patientName,
                clinicName: branch.branch || clinic?.clinic_name || 'Our Clinic',
                reviewLink: shouldSendGoogleLink ? branch.googleReviewLink : ' ', // Send empty string if already sent
                clientNumber: branch.commonSettings?.alertAdminForBadReview ? (branch.commonSettings?.alertAdminPhone?.[0] || branch.phone || branch.whatsappnumber || '') : '', // Branch number for alert messeges only if permission is granted
                contactNo: branch.phone || branch.whatsappnumber || '',
                patientLocation: patient.patientLocation || branch.city || '',
                reviewId: review._id.toString(),
                branchId: branch._id.toString(),
                clinicId: clinic._id.toString(),
                metadata: {
                    reviewId: review._id.toString(),
                },
            };

            this.logger.log(`[Review] Triggering FlowFlex for review ${review._id} with payload:`, payload);

            // Store whether we ATTEMPTED to send the link in this request (implicitly, by what we sent)
            // But we only mark it as 'Sent' in the DB when we get a positive response/webhook as per logic?
            // User requirement: "googleReviewLinkSent: true , if {payload.reviewLink} != ' ' && {response.rating} != 'Bad'"
            // So we wait for the response.

            // 1. Check Wallet Balance
            const balance = await this.walletService.checkBalance(clinicId);
            this.logger.log(`[Review] Wallet balance for clinic ${clinicId}: ₹${balance} (need ₹${this.REVIEW_COST})`);

            // Create Initial Notification Log
            const notificationLog = new this.notificationLogModel({
                clinicId: new Types.ObjectId(clinicId),
                phoneNumber: patient.phone,
                message: `Google review request sent to ${patient.patientName}`,
                cost: this.REVIEW_COST,
                status: NotificationStatus.PENDING,
                trigger: FlowFlexTriggerTopics.REVIEW_START,
                metadata: { reviewId: review._id },
            });

            if (balance < this.REVIEW_COST) {
                this.logger.error(`[Review] EXIT: Insufficient wallet balance ₹${balance} < ₹${this.REVIEW_COST} for clinic ${clinicId}`);
                review.reviewStatus = ReviewStatus.FAILED;
                await review.save();

                notificationLog.status = NotificationStatus.INSUFFICIENT_BALANCE;
                notificationLog.errorMessage = 'Insufficient wallet balance';
                await notificationLog.save();
                return;
            }

            // 2. Debit Wallet
            const { transaction } = await this.walletService.debitWallet(
                clinicId,
                this.REVIEW_COST,
                `Review request to ${patient.phone}`,
                { reviewId: review._id, ...payload.metadata },
            );

            notificationLog.walletTransactionId = (transaction as any)._id;

            try {
                const response = await this.flowFlexService.triggerEvent(FlowFlexTriggerTopics.REVIEW_START, payload);
                if (response.ok) {
                    notificationLog.status = NotificationStatus.SENT;
                    notificationLog.externalId = response.messageId;
                    this.logger.log(`Review request triggered for patient ${patientId}`);

                    // Deduct ALERT_COST if alertAdminForBadReview is enabled (alert number was included in payload)
                    if (branch.commonSettings?.alertAdminForBadReview) {
                        const alertPhone = payload.clientNumber;
                        const alertLog = new this.notificationLogModel({
                            clinicId: new Types.ObjectId(clinicId),
                            phoneNumber: alertPhone,
                            message: `Bad review alert pre-charge for patient ${patient.patientName}`,
                            cost: this.ALERT_COST,
                            status: NotificationStatus.PENDING,
                            trigger: FlowFlexTriggerTopics.REVIEW_ALERT_OWNER,
                            metadata: { reviewId: review._id },
                        });
                        try {
                            const alertBalance = await this.walletService.checkBalance(clinicId);
                            if (alertBalance < this.ALERT_COST) {
                                alertLog.status = NotificationStatus.INSUFFICIENT_BALANCE;
                                alertLog.errorMessage = 'Insufficient wallet balance for alert';
                            } else {
                                const { transaction: alertTx } = await this.walletService.debitWallet(
                                    clinicId,
                                    this.ALERT_COST,
                                    `Bad review alert to ${alertPhone}`,
                                    { reviewId: review._id, type: 'owner_alert' },
                                );
                                alertLog.walletTransactionId = (alertTx as any)._id;
                                alertLog.status = NotificationStatus.SENT;
                            }
                        } catch (alertError) {
                            alertLog.status = NotificationStatus.FAILED;
                            alertLog.errorMessage = alertError.message;
                            this.logger.error(`[Review] Alert cost deduction failed: ${alertError.message}`);
                        } finally {
                            await alertLog.save();
                        }
                    }

                } else {
                    notificationLog.status = NotificationStatus.FAILED;
                    notificationLog.errorMessage = response.error;

                    // 3. Refund Wallet on Failure
                    await this.refundReviewRequest(
                        clinicId,
                        this.REVIEW_COST,
                        transaction._id.toString(),
                    );
                    this.logger.error(`Failed to trigger review event: ${response.error}`);
                }
            } catch (error) {
                notificationLog.status = NotificationStatus.FAILED;
                notificationLog.errorMessage = error.message;

                // 3. Refund Wallet on Failure
                await this.refundReviewRequest(
                    clinicId,
                    this.REVIEW_COST,
                    transaction._id.toString(),
                );
                this.logger.error(`Failed to trigger review event: ${error.message}`);
                throw error;
            } finally {
                await notificationLog.save();
            }

            return review;
        } catch (error) {
            this.logger.error(`Error processing review request: ${error.message}`);
        }
    }

    private async refundReviewRequest(
        clinicId: string,
        amount: number,
        originalTransactionId: string,
    ): Promise<void> {
        try {
            await this.walletService.topUpWallet(
                clinicId,
                amount,
                `Refund for failed review request - ${originalTransactionId}`,
                { type: 'refund', originalTransactionId },
            );
        } catch (error) {
            this.logger.error(`Failed to refund clinic ${clinicId}: ${error.message}`);
        }
    }

    // Handles just saving the rating
    async saveRating(reviewId: string, rating: ReviewRating) {
        const review = await this.reviewModel.findById(reviewId);
        if (!review) throw new Error('Review not found');

        review.rating = rating;
        review.reviewStatus = ReviewStatus.REVIEWED;

        if (rating === ReviewRating.EXCELLENT || rating === ReviewRating.GOOD) {
            review.reviewStatus = ReviewStatus.RATED;
        }
        review.repliedAt = new Date();
        await review.save();
        return review;
    }

    // Handles saving feedback text
    async saveFeedback(reviewId: string, feedback: string) {
        const review = await this.reviewModel.findById(reviewId).populate('patientId branchId');
        if (!review) throw new Error('Review not found');

        review.feedback = feedback;
        review.reviewStatus = ReviewStatus.RATED;

        // Alert owner if bad rating
        // if (review.rating === ReviewRating.BAD) {
        //     review.resolutionStatus = ResolutionStatus.UNRESOLVED;
        //     await this.enqueueOwnerAlert(review._id.toString());
        // }

        review.repliedAt = new Date();
        await review.save();
        return review;
    }

    // New Webhook Handler
    async handleWebhookCallback(payload: { reviewId: string; rating?: ReviewRating; feedback?: string, reviewLink?: string }) {
        const { reviewId, rating, feedback } = payload;

        const review = await this.reviewModel.findById(reviewId);
        if (!review) {
            this.logger.warn(`Webhook received for unknown reviewId: ${reviewId}`);
            return { success: false, message: 'Review not found' };
        }

        const branch = await this.branchModel.findById(review.branchId);
        review.repliedAt = new Date();

        if (rating) {
            review.rating = rating;

            // Logic: status: if {response.rating} is Bad => 'Replied' else, 'Completed'
            if (rating === ReviewRating.BAD) {
                review.reviewStatus = ReviewStatus.REVIEWED;
                review.resolutionStatus = ResolutionStatus.UNRESOLVED;
            } else {
                review.reviewStatus = ReviewStatus.RATED;
                review.resolutionStatus = ResolutionStatus.RESOLVED;
            }

            // Logic: googleReviewLinkSent: true , if {payload.reviewLink} != ' ' && {response.rating} != 'Bad'
            // {payload.reviewLink} != ' ' is captured by review.linkSentInRequest
            if (!review.googleReviewLinkSent) {
                if (rating !== ReviewRating.BAD && review.linkSentInRequest) {
                    review.googleReviewLinkSent = true;
                }
            }
        }

        if (feedback) {
            review.feedback = feedback;
        }

        await review.save();

        // Alert owner if bad rating (Resolution is UNRESOLVED/IN_PROGRESS)
        // if (review.rating === ReviewRating.BAD) {
        //     await this.enqueueOwnerAlert(review._id.toString());
        // }

        return { success: true };
    }

    // Kept for backward compatibility
    async handleCallback(payload: { reviewId: string; rating?: ReviewRating; feedback?: string }) {
        return this.handleWebhookCallback(payload);
    }

    // async enqueueOwnerAlert(reviewId: string) {
    //     try {
    //         this.logger.log(`Enqueuing owner alert for review ${reviewId}`);
    //         await this.reviewQueue.add('send-owner-alert', { reviewId });
    //     } catch (error) {
    //         this.logger.error(`Error enqueuing owner alert: ${error.message}`);
    //     }
    // }

    // async processOwnerAlert(reviewId: string) {
    //     const review = await this.reviewModel.findById(reviewId).populate('patientId branchId');
    //     if (!review) {
    //         this.logger.error(`Review not found for owner alert: ${reviewId}`);
    //         return;
    //     }

    //     const branch = review.branchId as any;

    //     if (!branch.commonSettings?.alertAdminForBadReview) {
    //         this.logger.log(`alertAdminForBadReview is false for branch ${branch._id}. Skipping owner alert.`);
    //         return;
    //     }

    //     let recipients: string[] = branch.commonSettings?.alertAdminPhone || [];
    //     if (recipients.length === 0) {
    //         const defaultRecipient = branch.phone || branch.whatsappnumber;
    //         if (defaultRecipient) {
    //             recipients = [defaultRecipient];
    //         }
    //     }

    //     if (recipients.length === 0) {
    //         this.logger.warn(`No alert recipients found for branch ${branch._id}`);
    //         return;
    //     }

    //     const patient = review.patientId as any;
    //     const clinicId = review.clinicId.toString();

    //     for (const phone of recipients) {
    //         const destinationNumber = phone.startsWith('+') ? phone : `+91 ${phone}`;

    //         const alertPayload = {
    //             destinationNumber,
    //             patientName: patient.patientName,
    //             patientPhone: patient.phone,
    //             clinicName: branch.branch,
    //             rating: review.rating,
    //             feedback: review.feedback,
    //             reviewId: review._id.toString(),
    //             branchId: branch._id.toString(),
    //             clinicId: clinicId,
    //             metadata: {
    //                 reviewId: review._id.toString(),
    //                 type: 'owner_alert',
    //             },
    //         };

    //         // 1. Check Wallet Balance
    //         const balance = await this.walletService.checkBalance(clinicId);

    //         // Create Initial Notification Log
    //         const notificationLog = new this.notificationLogModel({
    //             clinicId: new Types.ObjectId(clinicId),
    //             phoneNumber: destinationNumber,
    //             message: `Bad Review Alert to Owner for patient ${patient.patientName}`,
    //             cost: this.ALERT_COST,
    //             status: NotificationStatus.PENDING,
    //             trigger: FlowFlexTriggerTopics.REVIEW_ALERT_OWNER,
    //             metadata: alertPayload.metadata,
    //         });

    //         if (balance < this.ALERT_COST) {
    //             this.logger.error(`Insufficient wallet balance for clinic ${clinicId} to send owner alert to ${destinationNumber}`);
    //             notificationLog.status = NotificationStatus.INSUFFICIENT_BALANCE;
    //             notificationLog.errorMessage = 'Insufficient wallet balance';
    //             await notificationLog.save();
    //             continue; // Try next recipient
    //         }

    //         // 2. Debit Wallet
    //         const { transaction } = await this.walletService.debitWallet(
    //             clinicId,
    //             this.ALERT_COST,
    //             `Owner alert for bad review - ${patient.phone}`,
    //             alertPayload.metadata,
    //         );

    //         notificationLog.walletTransactionId = (transaction as any)._id;

    //         try {
    //             const response = await this.flowFlexService.triggerEvent(FlowFlexTriggerTopics.REVIEW_ALERT_OWNER, alertPayload);
    //             if (response.ok) {
    //                 notificationLog.status = NotificationStatus.SENT;
    //                 notificationLog.externalId = response.messageId;
    //                 this.logger.log(`Owner alert triggered for bad review - patient ${patient.phone} to ${destinationNumber}`);
    //             } else {
    //                 notificationLog.status = NotificationStatus.FAILED;
    //                 notificationLog.errorMessage = response.error;

    //                 // 3. Refund Wallet on Failure
    //                 await this.refundReviewRequest(
    //                     clinicId,
    //                     this.ALERT_COST,
    //                     transaction._id.toString(),
    //                 );
    //                 this.logger.error(`Failed to trigger owner alert to ${destinationNumber}: ${response.error}`);
    //             }
    //         } catch (error) {
    //             notificationLog.status = NotificationStatus.FAILED;
    //             notificationLog.errorMessage = error.message;

    //             // 3. Refund Wallet on Failure
    //             await this.refundReviewRequest(
    //                 clinicId,
    //                 this.ALERT_COST,
    //                 transaction._id.toString(),
    //             );
    //             this.logger.error(`Failed to trigger owner alert to ${destinationNumber}: ${error.message}`);
    //         } finally {
    //             await notificationLog.save();
    //         }
    //     }
    // }

    async updateResolutionStatus(id: string, status: ResolutionStatus) {
        return this.reviewModel.findByIdAndUpdate(id, { resolutionStatus: status }, { new: true });
    }

    async deleteReview(id: string) {
        return this.reviewModel.findByIdAndDelete(id);
    }

    async updateReview(id: string, updateData: Partial<Review>) {
        return this.reviewModel.findByIdAndUpdate(id, updateData, { new: true });
    }

    async getDashboardData(query: { branchId?: any; clinicId?: any; start: string; end: string; resolutionStatus?: ResolutionStatus }) {
        let { branchId, clinicId, start, end, resolutionStatus } = query;

        // Safely extract IDs if they are passed as objects (e.g. from frontend state)
        if (clinicId && typeof clinicId === 'object') {
            clinicId = clinicId._id || clinicId.id || null;
        }
        if (branchId && typeof branchId === 'object') {
            branchId = branchId._id || branchId.id || null;
        }

        if (!clinicId) {
            throw new Error('Clinic ID is required');
        }

        const filter: any = {};
        filter.clinicId = new Types.ObjectId(clinicId);

        if (branchId) filter.branchId = new Types.ObjectId(branchId);
        if (resolutionStatus) filter.resolutionStatus = resolutionStatus;
        if (start && end) {
            filter.createdAt = {
                $gte: new Date(start),
                $lte: new Date(end),
            };
        }

        const [stats, reviews] = await Promise.all([
            this.reviewModel.aggregate([
                { $match: filter },
                {
                    $group: {
                        _id: '$rating',
                        count: { $sum: 1 },
                    },
                },
            ]),
            this.reviewModel.find({ ...filter, rating: { $exists: true, $ne: '' } })
                .sort({ createdAt: -1 })
                .limit(100),
        ]);

        const formattedStats = stats.reduce((acc, curr) => {
            if (curr._id) acc[curr._id] = curr.count;
            return acc;
        }, { Excellent: 0, Good: 0, Bad: 0 });
        return {
            stats: formattedStats,
            reviews,
        };
    }

    async getDashboardStats(query: { branchId?: any; clinicId?: any; start: string; end: string }) {
        let { branchId, clinicId, start, end } = query;

        // Safely extract IDs if they are passed as objects (e.g. from frontend state)
        if (clinicId && typeof clinicId === 'object') {
            clinicId = clinicId._id || clinicId.id || null;
        }
        if (branchId && typeof branchId === 'object') {
            branchId = branchId._id || branchId.id || null;
        }

        if (!clinicId) {
            throw new Error('Clinic ID is required');
        }

        const filter: any = {};
        filter.clinicId = new Types.ObjectId(clinicId);
        if (branchId) filter.branchId = new Types.ObjectId(branchId);
        if (start && end) {
            filter.createdAt = {
                $gte: new Date(start),
                $lte: new Date(end),
            };
        }

        const stats = await this.reviewModel.aggregate([
            { $match: filter },
            {
                $group: {
                    _id: null,
                    messegesSent: { $sum: 1 },
                    messegesRead: {
                        $sum: {
                            $cond: [{ $ne: ["$reviewStatus", ReviewStatus.PENDING] }, 1, 0]
                        }
                    },
                    totalWeightedRating: {
                        $sum: {
                            $switch: {
                                branches: [
                                    { case: { $eq: ["$rating", ReviewRating.BAD] }, then: 3 },
                                    { case: { $eq: ["$rating", ReviewRating.GOOD] }, then: 4 },
                                    { case: { $eq: ["$rating", ReviewRating.EXCELLENT] }, then: 5 }
                                ],
                                default: 0
                            }
                        }
                    },
                    ratedCount: {
                        $sum: {
                            $cond: [{ $ifNull: ["$rating", false] }, 1, 0]
                        }
                    }
                }
            },
            {
                $project: {
                    _id: 0,
                    messegesSent: 1,
                    messegesRead: 1,
                    conversations: "$messegesRead",
                    messegesReadRate: {
                        $cond: [
                            { $gt: ["$messegesSent", 0] },
                            { $round: [{ $multiply: [{ $divide: ["$messegesRead", "$messegesSent"] }, 100] }, 2] },
                            0
                        ]
                    },
                    averageRating: {
                        $cond: [
                            { $gt: ["$ratedCount", 0] },
                            { $round: [{ $divide: ["$totalWeightedRating", "$ratedCount"] }, 2] },
                            0
                        ]
                    }
                }
            }
        ]);

        return stats[0] || {
            messegesSent: 0,
            messegesRead: 0,
            conversations: 0,
            messegesReadRate: 0,
            averageRating: 0
        };
    }

    async getMessagesSent(query: { branchId?: string; clinicId?: string; start?: string; end?: string; page?: number; limit?: number }) {
        let { branchId, clinicId, start, end, page = 1, limit = 10 } = query;

        if (clinicId && typeof clinicId === 'object') {
            clinicId = (clinicId as any)._id || (clinicId as any).id || null;
        }
        if (branchId && typeof branchId === 'object') {
            branchId = (branchId as any)._id || (branchId as any).id || null;
        }

        if (!clinicId) {
            throw new Error('Clinic ID is required');
        }

        const filter: any = { clinicId: new Types.ObjectId(clinicId) };
        if (branchId) {
            filter.branchId = new Types.ObjectId(branchId);
        }

        if (start && end) {
            filter.createdAt = {
                $gte: new Date(start),
                $lte: new Date(end),
            };
        }

        const skip = (page - 1) * limit;

        const [reviews, total] = await Promise.all([
            this.reviewModel.find(filter)
                .populate('patientId', 'patientName phone')
                .populate('branchId', 'branch')
                .sort({ createdAt: -1 })
                .skip(skip)
                .limit(limit)
                .exec(),
            this.reviewModel.countDocuments(filter),
        ]);

        return {
            reviews,
            total,
            page,
            limit,
            totalPages: Math.ceil(total / limit),
        };
    }
}