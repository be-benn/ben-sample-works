import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export type ReviewDocument = Review & Document;

export enum ReviewRating {
    EXCELLENT = 'Excellent',
    GOOD = 'Good',
    BAD = 'Bad',
}

export enum ReviewStatus {
    PENDING = 'Pending',
    REVIEWED = 'Reviewed',
    RATED = 'Rated',
    FAILED = 'Failed',
}

export enum ResolutionStatus {
    PENDING = 'Pending',
    RESOLVED = 'Resolved',
    UNRESOLVED = 'Unresolved',
}

@Schema({ timestamps: true })
export class Review {
    @Prop({ type: Types.ObjectId, ref: 'Patient', required: true })
    patientId: Types.ObjectId;

    @Prop({ type: Types.ObjectId, ref: 'Branch', required: true })
    branchId: Types.ObjectId;

    @Prop({ type: Types.ObjectId, ref: 'Clinic', required: true })
    clinicId: Types.ObjectId;

    @Prop({ type: Types.ObjectId, ref: 'Treatment' })
    treatmentId: Types.ObjectId;

    @Prop()
    patientName: string;

    @Prop()
    patientPhone: string;

    @Prop({ type: String, enum: ReviewRating })
    rating: ReviewRating;

    @Prop()
    feedback: string;

    @Prop({ type: String, enum: ReviewStatus, default: ReviewStatus.PENDING })
    reviewStatus: ReviewStatus;

    @Prop({ type: String, enum: ResolutionStatus, default: ResolutionStatus.PENDING })
    resolutionStatus: ResolutionStatus;

    @Prop()
    reviewImage?: string;

    @Prop()
    sentAt: Date;

    @Prop()
    repliedAt: Date;

    @Prop({ type: Boolean, default: false })
    googleReviewLinkSent: boolean;

    @Prop({ type: Boolean, default: false })
    linkSentInRequest: boolean;
}

export const ReviewSchema = SchemaFactory.createForClass(Review);