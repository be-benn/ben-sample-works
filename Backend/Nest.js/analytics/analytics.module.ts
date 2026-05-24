import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ConfigModule } from '@nestjs/config';
import { GuardsModule } from 'src/guards/guards.module';

import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';

import { Appointment, AppointmentSchema } from 'src/appointment/appointment.schema';
import { Patient, PatientSchema } from 'src/patient/patient.schema';
import { PatientInvoice, PatientInvoiceSchema } from 'src/patient-invoice/entities/patient-invoice.schema';
import { Expense, ExpenseTransactionSchema } from 'src/expenses/entities/expense.schema';
import { Team, TeamSchema } from 'src/team/team.schema';
import { Branch, BranchSchema } from 'src/branches/branches.schema';
import { InvAlert, InvAlertSchema } from 'src/inventory/alerts/alert.schema';
import { InventoryItem, InventoryItemSchema } from 'src/inventory/items/item.schema';
import { Batch, BatchSchema } from 'src/inventory/batches/batch.schema';
import { Review, ReviewSchema } from 'src/reviews/review.schema';
import { Transaction, TransactionSchema } from 'src/transactions/entities/transaction.schema';
import { Income, IncomeSchema } from 'src/incomes/entities/income.schema';
@Module({
  imports: [
    ConfigModule,
    GuardsModule,
    MongooseModule.forFeature([
      { name: Appointment.name, schema: AppointmentSchema },
      { name: Patient.name, schema: PatientSchema },
      { name: PatientInvoice.name, schema: PatientInvoiceSchema },
      { name: Expense.name, schema: ExpenseTransactionSchema },
      { name: Team.name, schema: TeamSchema },
      { name: Branch.name, schema: BranchSchema },
      { name: InvAlert.name, schema: InvAlertSchema },
      { name: InventoryItem.name, schema: InventoryItemSchema },
      { name: 'InventoryBatch', schema: BatchSchema },
      { name: Review.name, schema: ReviewSchema },
      { name: Transaction.name, schema: TransactionSchema },
      { name: Income.name, schema: IncomeSchema },
    ]),
  ],
  controllers: [AnalyticsController],
  providers: [AnalyticsService],
})
export class AnalyticsModule {}
