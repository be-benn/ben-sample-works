import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { Review, ReviewSchema } from './review.schema';
import { ReviewService } from './review.service';
import { ReviewController } from './review.controller';
import { FlowFlexModule } from 'src/flowfelx/flowflex.module';
import { Branch, BranchSchema } from 'src/branches/branches.schema';
import { Patient, PatientSchema } from 'src/patient/patient.schema';
import { Clinic, ClinicSchema } from 'src/clinic/clinic.schema';

import { ReviewProcessor } from './review.processor';
import { BullModule } from '@nestjs/bullmq';
import { WalletModule } from 'src/wallet/wallet.module';
import { NotificationLog, NotificationLogSchema } from 'src/notification/schemas/notification.schema';
import { GuardsModule } from 'src/guards/guards.module';

@Module({
    imports: [
        GuardsModule,
        MongooseModule.forFeature([
            { name: Review.name, schema: ReviewSchema },
            { name: Branch.name, schema: BranchSchema },
            { name: Patient.name, schema: PatientSchema },
            { name: Clinic.name, schema: ClinicSchema },
            { name: NotificationLog.name, schema: NotificationLogSchema },
        ]),
        BullModule.registerQueue({
            name: 'review',
        }),
        FlowFlexModule,
        WalletModule,
    ],
    controllers: [ReviewController],
    providers: [ReviewService, ReviewProcessor],
    exports: [ReviewService],
})
export class ReviewModule { }