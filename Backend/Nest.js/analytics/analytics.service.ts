import { Injectable, OnModuleInit } from "@nestjs/common";
import { InjectModel } from "@nestjs/mongoose";
import { Model, Types } from "mongoose";
import { ConfigService } from "@nestjs/config";
import { Redis } from "ioredis";

import { Appointment } from "src/appointment/appointment.schema";
import { Patient } from "src/patient/patient.schema";
import { PatientInvoice } from "src/patient-invoice/entities/patient-invoice.schema";
import { Expense } from "src/expenses/entities/expense.schema";
import { Team } from "src/team/team.schema";
import { Branch, BranchDocument } from "src/branches/branches.schema";
import { InvAlert, AlertType } from "src/inventory/alerts/alert.schema";
import { InventoryItem } from "src/inventory/items/item.schema";
import { Batch } from "src/inventory/batches/batch.schema";
import { Review } from "src/reviews/review.schema";
import { Treatment } from "src/treatment/treament.schema";
import { TreatmentPlan } from "src/treatment-plan/treatment.plan.schema";
import { Transaction } from "src/transactions/entities/transaction.schema";
import { Income } from "src/incomes/entities/income.schema";
@Injectable()
export class AnalyticsService implements OnModuleInit {
  private redis: Redis;

  constructor(
    @InjectModel(Appointment.name) private appointmentModel: Model<Appointment>,
    @InjectModel(Patient.name) private patientModel: Model<Patient>,
    @InjectModel(PatientInvoice.name)
    private invoiceModel: Model<PatientInvoice>,
    @InjectModel(Expense.name) private expenseModel: Model<Expense>,
    @InjectModel(Team.name) private teamModel: Model<Team>,
    @InjectModel(Branch.name) private branchModel: Model<BranchDocument>,
    @InjectModel(InvAlert.name) private alertModel: Model<InvAlert>,
    @InjectModel(InventoryItem.name) private itemModel: Model<InventoryItem>,
    @InjectModel("InventoryBatch") private batchModel: Model<Batch>,
    @InjectModel(Review.name) private reviewModel: Model<Review>,
    @InjectModel(Treatment.name) private treatmentModel: Model<Treatment>,
    @InjectModel(TreatmentPlan.name)
    private treatmentPlanModel: Model<TreatmentPlan>,
    @InjectModel(Transaction.name) private transactionModel: Model<Transaction>,
    @InjectModel(Income.name) private incomeModel: Model<Income>,
    private configService: ConfigService,
  ) {}

  onModuleInit() {
    this.redis = new Redis({
      host: this.configService.get("REDIS_HOST", "localhost"),
      port: this.configService.get("REDIS_PORT", 6379),
      password: this.configService.get("REDIS_PASSWORD"),
    });
  }

  // ── Cache helpers ───────────────────────────────────────────────────────────
  private cacheKey(group: string, id: string, params: string) {
    return `analytics:${group}:${id}:${params}`;
  }

  private async getOrSet<T>(
    key: string,
    ttlSecs: number,
    fn: () => Promise<T>,
  ): Promise<T> {
    try {
      const cached = await this.redis.get(key);
      if (cached) return JSON.parse(cached);
    } catch (_) {}
    const result = await fn();
    try {
      await this.redis.set(key, JSON.stringify(result), "EX", ttlSecs);
    } catch (_) {}
    return result;
  }

  // ── Schema facts (confirmed from codebase) ─────────────────────────────────
  // appointment.branchId   → ObjectId (schema), but created/queried as string in some places
  // appointment.doctor     → string (userId)
  // appointment.dateString → Date
  // patientInvoice.branchId→ string
  // patientInvoice.status  → 'live' for valid invoices
  // team.branchId          → created with .toString() → stored as string (see team.service.ts:199)
  // team.category          → free text, doctors stored as 'Doctor' (capital D)
  // team.userId            → ObjectId ref to User
  // review.branchId        → ObjectId

  private dr(start: string, end: string) {
    return { $gte: new Date(start), $lte: new Date(end) };
  }

  private liveInvoiceBase(branchId: string) {
    return { branchId, status: "live", isDeleted: { $ne: true } };
  }

  // Returns the correct comparison range for a given [start, end] window.
  // • "This Month" (start = YYYY-MM-01T00:00:00.000Z) → full previous calendar month
  // • Everything else (Today / Yesterday / Last 7 Days / custom) → same-length window
  //   immediately before `start` — which is already the right behaviour for those filters.
  private getPrevRange(start: string, end: string) {
    const s = new Date(start);
    // Detect "This Month": start is midnight UTC on the 1st of any month
    if (
      s.getUTCDate() === 1 &&
      s.getUTCHours() === 0 &&
      s.getUTCMinutes() === 0 &&
      s.getUTCSeconds() === 0
    ) {
      const prevMonthEnd = new Date(
        Date.UTC(s.getUTCFullYear(), s.getUTCMonth(), 0, 23, 59, 59, 999),
      );
      const prevMonthStart = new Date(
        Date.UTC(s.getUTCFullYear(), s.getUTCMonth() - 1, 1),
      );
      return { $gte: prevMonthStart, $lte: prevMonthEnd };
    }
    // All other filters: mirror the same duration before `start`
    const duration = new Date(end).getTime() - s.getTime();
    return {
      $gte: new Date(s.getTime() - duration),
      $lte: new Date(s.getTime() - 1),
    };
  }

  // ── GROUP A: Admin Financial ────────────────────────────────────────────────
  // KPI cards + Revenue vs Expenses chart + Payment Mode donut — Cache 10 min
  async getAdminFinancial(branchId: string, start: string, end: string) {
    const key = this.cacheKey("admin-financial", branchId, `${start}:${end}`);
    return this.getOrSet(key, 600, async () => {
      const branchOid = new Types.ObjectId(branchId);
      const dateRange = this.dr(start, end);
      const prevRange = this.getPrevRange(start, end);

      const dateRangeFilter = {
        $or: [
          { date: dateRange },
          { $and: [{ date: { $exists: false } }, { createdAt: dateRange }] },
        ],
      };
      
      const prevRangeFilter = {
        $or: [
          { date: prevRange },
          { $and: [{ date: { $exists: false } }, { createdAt: prevRange }] },
        ],
      };

      const [
        invoices,
        expenses,
        prevInvoices,
        prevExpenses,
        transactions,
        incomes,
        prevTransactions,
        prevIncomes,
      ] = await Promise.all([
        this.invoiceModel
          .find({ ...this.liveInvoiceBase(branchId), createdAt: dateRange })
          .lean(),
        this.expenseModel
          .find({
            branchId: { $in: [branchOid, branchId] },
            $or: [{ date: dateRange }, { createdAt: dateRange }],
          })
          .lean(),
        this.invoiceModel
          .find({ ...this.liveInvoiceBase(branchId), createdAt: prevRange })
          .lean(),
        this.expenseModel
          .find({
            branchId: { $in: [branchOid, branchId] },
            $or: [{ date: prevRange }, { createdAt: prevRange }],
          })
          .lean(),
        this.transactionModel.find({ branchId, ...dateRangeFilter }).lean(),
        this.incomeModel.find({ branchId: branchOid, ...dateRangeFilter }).lean(),
        this.transactionModel.find({ branchId, ...prevRangeFilter }).lean(),
        this.incomeModel.find({ branchId: branchOid, ...prevRangeFilter }).lean(),
      ]);

      const allData = [...transactions, ...incomes];
      const prevAllData = [...prevTransactions, ...prevIncomes];

      const totalRevenue = +allData
        .reduce((s, i) => s + (Number((i as any).amount) || 0), 0)
        .toFixed(2);
      const totalDiscount = +invoices
        .reduce((s, i) => s + (i.discount || 0), 0)
        .toFixed(2);
      const totalOutstanding = +invoices
        .reduce((s, i) => s + (i.dueAmount || 0), 0)
        .toFixed(2);
      const totalExpense = +expenses
        .reduce((s, e) => s + ((e as any).amount || 0), 0)
        .toFixed(2);
      const profitMargin =
        totalRevenue > 0
          ? ((totalRevenue - totalExpense) / totalRevenue) * 100
          : 0;

      const prevRevenue = +prevAllData
        .reduce((s, i) => s + (Number((i as any).amount) || 0), 0)
        .toFixed(2);
      const prevExpense = +prevExpenses
        .reduce((s, e) => s + ((e as any).amount || 0), 0)
        .toFixed(2);
      const prevDiscount = +prevInvoices
        .reduce((s, i) => s + (i.discount || 0), 0)
        .toFixed(2);
      const trendRevenue =
        prevRevenue > 0
          ? ((totalRevenue - prevRevenue) / prevRevenue) * 100
          : 0;
      const trendExpense =
        prevExpense > 0
          ? ((totalExpense - prevExpense) / prevExpense) * 100
          : 0;
      const trendDiscount =
        prevDiscount > 0
          ? ((totalDiscount - prevDiscount) / prevDiscount) * 100
          : 0;

      return {
        kpi: {
          totalRevenue,
          totalExpense,
          profitMargin: +profitMargin.toFixed(2),
          discountsGiven: totalDiscount,
          outstandingPayments: totalOutstanding,
          trendRevenue: +trendRevenue.toFixed(2),
          trendExpense: +trendExpense.toFixed(2),
          trendDiscount: +trendDiscount.toFixed(2),
        },
        revenueVsExpenses: this.buildWeeklyBuckets(
          start,
          end,
          transactions,
          incomes,
          expenses,
        ),
        paymentMode: this.buildPaymentMode(allData),
      };
    });
  }

  private buildWeeklyBuckets(
    start: string,
    end: string,
    transactions: any[],
    incomes: any[],
    expenses: any[],
  ) {
    const startDate = new Date(start);
    const endDate = new Date(end);
    const totalMs = endDate.getTime() - startDate.getTime();
    const dayMs = 24 * 60 * 60 * 1000;
    const totalDays = Math.ceil(totalMs / dayMs);
    const labels: string[] = [];
    const revenue: number[] = [];
    const expArr: number[] = [];

    // Check if this looks like a "This Month" filter (starts on the 1st of any month)
    const isThisMonthFilter =
      startDate.getUTCDate() === 1 &&
      startDate.getUTCHours() === 0 &&
      startDate.getUTCMinutes() === 0;

    if (totalDays <= 14 && !isThisMonthFilter) {
      // Daily buckets for short ranges (up to 2 weeks)
      for (let i = 0; i < totalDays; i++) {
        const bStart = new Date(startDate.getTime() + i * dayMs);
        const bEnd = new Date(startDate.getTime() + (i + 1) * dayMs);
        labels.push(bStart.toLocaleDateString("en-IN", { weekday: "short" }));
        const bRevenue =
          transactions
            .filter((t) => {
              const d = new Date(t.date || t.createdAt);
              return d >= bStart && d < bEnd;
            })
            .reduce((s, t) => s + (Number(t.amount) || 0), 0) +
          incomes
            .filter((i) => {
              const d = new Date(i.date || i.createdAt);
              return d >= bStart && d < bEnd;
            })
            .reduce((s, i) => s + (Number(i.amount) || 0), 0);
        revenue.push(+bRevenue.toFixed(2));
        expArr.push(
          +expenses
            .filter((e) => {
              const d = new Date((e as any).date || (e as any).createdAt);
              return d >= bStart && d < bEnd;
            })
            .reduce((s, e) => s + ((e as any).amount || 0), 0)
            .toFixed(2),
        );
      }
    } else {
      // Weekly buckets for longer ranges
      const numBuckets = Math.min(
        Math.max(1, Math.ceil(totalMs / (7 * dayMs))),
        12,
      );
      const bucketMs = totalMs / numBuckets;
      for (let i = 0; i < numBuckets; i++) {
        const bStart = new Date(startDate.getTime() + i * bucketMs);
        const bEnd = new Date(startDate.getTime() + (i + 1) * bucketMs);
        labels.push(`W${i + 1}`);
        const bRevenue =
          transactions
            .filter((t) => {
              const d = new Date(t.date || t.createdAt);
              return d >= bStart && d < bEnd;
            })
            .reduce((s, t) => s + (Number(t.amount) || 0), 0) +
          incomes
            .filter((i) => {
              const d = new Date(i.date || i.createdAt);
              return d >= bStart && d < bEnd;
            })
            .reduce((s, i) => s + (Number(i.amount) || 0), 0);
        revenue.push(+bRevenue.toFixed(2));
        expArr.push(
          +expenses
            .filter((e) => {
              const d = new Date((e as any).date || (e as any).createdAt);
              return d >= bStart && d < bEnd;
            })
            .reduce((s, e) => s + ((e as any).amount || 0), 0)
            .toFixed(2),
        );
      }
    }
    return { labels, revenue, expenses: expArr };
  }

  private buildPaymentMode(allData: any[]) {
    const mode = { upi: 0, cash: 0, card: 0, bankTransfer: 0, total: 0 };
    for (const item of allData) {
      const amt = Number(item.amount) || 0;
      mode.total += amt;

      const m = (item.paymentMethod || item.paymentType || "cash").toLowerCase();
      if (["upi", "gpay", "paytm", "phonepe"].includes(m)) mode.upi += amt;
      else if (m === "cash") mode.cash += amt;
      else if (["card", "credit card", "debit card"].includes(m))
        mode.card += amt;
      else if (["bank", "neft", "rtgs", "imps", "bank transfer"].includes(m))
        mode.bankTransfer += amt;
      else mode.cash += amt; // default
    }
    const pct = (v: number) =>
      mode.total > 0 ? +((v / mode.total) * 100).toFixed(2) : 0;
    return {
      upi: { amount: mode.upi, percentage: pct(mode.upi) },
      cash: { amount: mode.cash, percentage: pct(mode.cash) },
      card: { amount: mode.card, percentage: pct(mode.card) },
      bankTransfer: {
        amount: mode.bankTransfer,
        percentage: pct(mode.bankTransfer),
      },
      total: mode.total,
    };
  }

  // ── GROUP B: Admin Appointments & Patients ──────────────────────────────────
  // Mini stats + Appointment Trends chart + Top Performing Doctors — Cache 3 min
  async getAdminAppointmentsPatients(
    branchId: string,
    start: string,
    end: string,
  ) {
    const key = this.cacheKey(
      "admin-appt-patients",
      branchId,
      `${start}:${end}`,
    );
    return this.getOrSet(key, 180, async () => {
      const startDate = new Date(start);
      const endDate = new Date(end);
      const prevRange = this.getPrevRange(start, end);

      const [
        totalAppointments,
        totalCheckIns,
        totalCompleted,
        totalInProgress,
        activePatients,
        newPatients,
        appointmentsByDay,
        topDoctorsRaw,
        prevAppointments,
        prevCheckIns,
        prevCompleted,
        prevInProgress,
      ] = await Promise.all([
        this.appointmentModel.countDocuments({
          branchId: { $in: [new Types.ObjectId(branchId), branchId] },
          dateString: { $gte: startDate, $lte: endDate },
        }),
        this.appointmentModel.countDocuments({
          branchId: { $in: [new Types.ObjectId(branchId), branchId] },
          dateString: { $gte: startDate, $lte: endDate },
          status: { $in: ["Check In", "Completed", "In process"] },
        }),
        this.appointmentModel.countDocuments({
          branchId: { $in: [new Types.ObjectId(branchId), branchId] },
          dateString: { $gte: startDate, $lte: endDate },
          status: "Completed",
        }),
        this.appointmentModel.countDocuments({
          branchId: { $in: [new Types.ObjectId(branchId), branchId] },
          dateString: { $gte: startDate, $lte: endDate },
          status: "In process",
        }),
        this.patientModel.countDocuments({ branchId }),
        this.patientModel.countDocuments({
          branchId,
          createdAt: { $gte: startDate, $lte: endDate },
        }),
        // Day-of-week breakdown for trends chart
        this.appointmentModel.aggregate([
          {
            $match: {
              branchId: { $in: [new Types.ObjectId(branchId), branchId] },
              dateString: { $gte: startDate, $lte: endDate },
            },
          },
          {
            $group: { _id: { $dayOfWeek: "$dateString" }, count: { $sum: 1 } },
          },
        ]),
        // Top doctors: group appointments by doctor userId, then lookup team for name
        this.appointmentModel.aggregate([
          {
            $match: {
              branchId: { $in: [new Types.ObjectId(branchId), branchId] },
              dateString: { $gte: startDate, $lte: endDate },
            },
          },
          {
            $group: {
              _id: "$doctor",
              appointments: { $sum: 1 },
              checkins: {
                $sum: { $cond: [{ $in: ["$status", ["Check In", "Completed", "In process"]] }, 1, 0] },
              },
              completed: {
                $sum: { $cond: [{ $eq: ["$status", "Completed"] }, 1, 0] },
              },
              inProgress: {
                $sum: { $cond: [{ $eq: ["$status", "In process"] }, 1, 0] },
              },
              doctorName: { $first: "$doctorName" },
            },
          },
          { $sort: { appointments: -1 } },
          { $limit: 8 },
          // Join to team to get proper name
          {
            $lookup: {
              from: "teams",
              let: { uid: "$_id" },
              pipeline: [
                {
                  $match: {
                    $expr: { $eq: [{ $toString: "$userId" }, "$$uid"] },
                  },
                },
                { $project: { name: 1 } },
              ],
              as: "teamInfo",
            },
          },
          {
            $lookup: {
              from: "users",
              let: { uid: "$_id" },
              pipeline: [
                {
                  $match: { $expr: { $eq: [{ $toString: "$_id" }, "$$uid"] } },
                },
                { $project: { profileImage: 1 } },
              ],
              as: "userInfo",
            },
          },
          {
            $lookup: {
              from: "branches",
              let: { bid: "$branchId" },
              pipeline: [
                {
                  $match: {
                    $expr: {
                      $or: [
                        { $eq: ["$_id", "$$bid"] },
                        {
                          $eq: [{ $toString: "$_id" }, { $toString: "$$bid" }],
                        },
                      ],
                    },
                  },
                },
                { $project: { logo: 1, clinicId: 1 } },
              ],
              as: "branchInfo",
            },
          },
          {
            $lookup: {
              from: "clinics",
              let: { cid: { $arrayElemAt: ["$branchInfo.clinicId", 0] } },
              pipeline: [
                {
                  $match: {
                    $expr: {
                      $or: [
                        { $eq: ["$_id", "$$cid"] },
                        {
                          $eq: [{ $toString: "$_id" }, { $toString: "$$cid" }],
                        },
                      ],
                    },
                  },
                },
                { $project: { icon: 1 } },
              ],
              as: "clinicInfo",
            },
          },
          {
            $addFields: {
              resolvedName: {
                $ifNull: [
                  { $arrayElemAt: ["$teamInfo.name", 0] },
                  "$doctorName",
                ],
              },
              profileImg: { $arrayElemAt: ["$userInfo.profileImage", 0] },
              branchLogo: { $arrayElemAt: ["$branchInfo.logo", 0] },
              clinicIcon: { $arrayElemAt: ["$clinicInfo.icon", 0] },
            },
          },
        ]),
        this.appointmentModel.countDocuments({
          branchId: { $in: [new Types.ObjectId(branchId), branchId] },
          dateString: prevRange,
        }),
        this.appointmentModel.countDocuments({
          branchId: { $in: [new Types.ObjectId(branchId), branchId] },
          dateString: prevRange,
          status: { $in: ["Check In", "Completed", "In process"] },
        }),
        this.appointmentModel.countDocuments({
          branchId: { $in: [new Types.ObjectId(branchId), branchId] },
          dateString: prevRange,
          status: "Completed",
        }),
        this.appointmentModel.countDocuments({
          branchId: { $in: [new Types.ObjectId(branchId), branchId] },
          dateString: prevRange,
          status: "In process",
        }),
      ]);

      // Enrich top doctors with revenue from invoices
      const topDoctors = await Promise.all(
        topDoctorsRaw.map(async (d, i) => {
          const revenueAgg = await this.invoiceModel.aggregate([
            {
              $match: {
                ...this.liveInvoiceBase(branchId),
                createdAt: { $gte: startDate, $lte: endDate },
              },
            },
            {
              $lookup: {
                from: "appointments",
                localField: "appointmentId",
                foreignField: "_id",
                as: "apt",
              },
            },
            { $unwind: { path: "$apt", preserveNullAndEmptyArrays: true } },
            { $match: { "apt.doctor": d._id } },
            { $group: { _id: null, total: { $sum: "$receivedAmount" } } },
            { $project: { total: { $round: ["$total", 2] } } },
          ]);
          return {
            rank: i + 1,
            doctorId: d._id,
            name: d.resolvedName || d.doctorName || "Unknown",
            profileImg: d.profileImg || null,
            branchLogo: d.branchLogo || null,
            clinicIcon: d.clinicIcon || null,
            appointments: d.appointments,
            checkins: d.checkins || 0,
            completed: d.completed || 0,
            inProgress: d.inProgress || 0,
            revenue: revenueAgg[0]?.total || 0,
          };
        }),
      );

      const dayMap: Record<number, string> = {
        1: "Sun",
        2: "Mon",
        3: "Tue",
        4: "Wed",
        5: "Thu",
        6: "Fri",
        7: "Sat",
      };
      const dayCountMap: Record<number, number> = {};
      appointmentsByDay.forEach((d) => {
        dayCountMap[d._id] = d.count;
      });
      const trendOrder = [2, 3, 4, 5, 6, 7, 1]; // Mon–Sun

      const trendAppointments =
        prevAppointments > 0
          ? ((totalAppointments - prevAppointments) / prevAppointments) * 100
          : 0;
      const trendCheckIns =
        prevCheckIns > 0
          ? ((totalCheckIns - prevCheckIns) / prevCheckIns) * 100
          : 0;
      const trendCompleted =
        prevCompleted > 0
          ? ((totalCompleted - prevCompleted) / prevCompleted) * 100
          : 0;
      const trendInProgress =
        prevInProgress > 0
          ? ((totalInProgress - prevInProgress) / prevInProgress) * 100
          : 0;

      return {
        miniStats: {
          appointments: totalAppointments,
          trendAppointments: +trendAppointments.toFixed(2),
          checkins: totalCheckIns,
          trendCheckIns: +trendCheckIns.toFixed(2),
          completed: totalCompleted,
          trendCompleted: +trendCompleted.toFixed(2),
          inProgress: totalInProgress,
          trendInProgress: +trendInProgress.toFixed(2),
          activePatients,
          newLeads: newPatients,
        },
        appointmentTrends: {
          labels: trendOrder.map((d) => dayMap[d]),
          data: trendOrder.map((d) => dayCountMap[d] || 0),
        },
        topDoctors,
      };
    });
  }

  // ── GROUP C: Admin Branches ─────────────────────────────────────────────────
  // Org totals + Branch cards — Cache 10 min
  async getAdminBranches(branchId: string, start: string, end: string) {
    const key = this.cacheKey("admin-branches", branchId, `${start}:${end}`);
    return this.getOrSet(key, 600, async () => {
      const branchOid = new Types.ObjectId(branchId);
      const startDate = new Date(start);
      const endDate = new Date(end);

      const thisBranch = await this.branchModel.findById(branchOid).lean();
      const clinicId = (thisBranch as any)?.clinicId;

      const allBranches = await this.branchModel
        .find({ clinicId, isDelete: { $ne: true } })
        .populate("clinicId", "icon")
        .lean();

      // team.branchId is stored as string (see team.service.ts line 199: branchId: createTeamDto.branchId?.toString())
      // team.category 'Doctor' — capital D (confirmed team.service.ts line 402)
      const [doctors, supportStaff] = await Promise.all([
        this.teamModel.countDocuments({
          branchId: { $in: [branchOid, branchId] },
          category: "Doctor",
        }),
        this.teamModel.countDocuments({
          branchId: { $in: [branchOid, branchId] },
          category: { $ne: "Doctor" },
        }),
      ]);

      const branchStats = await Promise.all(
        allBranches.map(async (branch) => {
          const bid = (branch as any)._id as Types.ObjectId;
          const bidStr = bid.toString();
          const dateRangeFilter = {
            $or: [
              { date: { $gte: startDate, $lte: endDate } },
              { $and: [{ date: { $exists: false } }, { createdAt: { $gte: startDate, $lte: endDate } }] },
            ],
          };

          const [txAgg, incAgg, appointments, checkins, completed, inProgress, staffCount] =
            await Promise.all([
              this.transactionModel.aggregate([
                { $match: { branchId: { $in: [bid, bidStr] }, ...dateRangeFilter } },
                { $group: { _id: null, total: { $sum: "$amount" } } },
              ]),
              this.incomeModel.aggregate([
                { $match: { branchId: { $in: [bid, bidStr] }, ...dateRangeFilter } },
                { $group: { _id: null, total: { $sum: "$amount" } } },
              ]),
              this.appointmentModel.countDocuments({
                branchId: { $in: [bid, bidStr] },
                dateString: { $gte: startDate, $lte: endDate },
              }),
              this.appointmentModel.countDocuments({
                branchId: { $in: [bid, bidStr] },
                dateString: { $gte: startDate, $lte: endDate },
                status: { $in: ["Check In", "Completed", "In process"] },
              }),
              this.appointmentModel.countDocuments({
                branchId: { $in: [bid, bidStr] },
                dateString: { $gte: startDate, $lte: endDate },
                status: "Completed",
              }),
              this.appointmentModel.countDocuments({
                branchId: { $in: [bid, bidStr] },
                dateString: { $gte: startDate, $lte: endDate },
                status: "In process",
              }),
              this.teamModel.countDocuments({
                branchId: { $in: [bid, bidStr] },
              }),
            ]);

          const totalRev = +( (txAgg[0]?.total || 0) + (incAgg[0]?.total || 0) ).toFixed(2);

          return {
            branchId: bidStr,
            name: (branch as any).city || (branch as any).branch || "Branch",
            revenue: totalRev,
            appointments,
            checkins,
            completed,
            inProgress,
            staffCount,
            logo: (branch as any).logo,
            clinicIcon: (branch as any).clinicId?.icon,
          };
        }),
      );

      return {
        orgStats: {
          totalBranches: allBranches.length,
          totalDoctors: doctors,
          totalSupportStaff: supportStaff,
        },
        branches: branchStats,
      };
    });
  }

  // ── GROUP D: Admin Inventory & Alerts ───────────────────────────────────────
  // Alert counts + top items + low stock list — Cache 5 min
  async getAdminInventoryAlerts(branchId: string) {
    const key = this.cacheKey("admin-inventory", branchId, "static");
    return this.getOrSet(key, 300, async () => {
      const branchOid = new Types.ObjectId(branchId);

      const [lowStockAlerts, topItems] = await Promise.all([
        this.alertModel
          .find({
            branchId: branchOid,
            type: AlertType.LOW_STOCK,
            status: "UNREAD",
          })
          .populate("itemId", "name minStock")
          .limit(50)
          .lean(),
        this.itemModel
          .find({ branchId: branchOid })
          .sort({ minStock: -1 })
          .limit(12)
          .lean(),
      ]);

      const itemIds = topItems.map((i) => i._id);
      const stocks = await this.batchModel.aggregate([
        { $match: { branchId: branchOid, itemId: { $in: itemIds } } },
        { $group: { _id: "$itemId", total: { $sum: "$qtyAvailable" } } },
        { $project: { total: { $round: ["$total", 2] } } },
      ]);

      const stockMap: Record<string, number> = {};
      stocks.forEach((s) => {
        stockMap[s._id.toString()] = s.total;
      });

      return {
        alerts: {
          lowStockCount: lowStockAlerts.length,
          outOfStockCount: topItems.filter(
            (i) => (stockMap[i._id.toString()] || 0) === 0,
          ).length,
        },
        topUsedItems: topItems.slice(0, 4).map((item) => ({
          name: item.name,
          units: stockMap[item._id.toString()] || 0,
        })),
        lowStockItems: lowStockAlerts.slice(0, 5).map((a) => ({
          name: (a.itemId as any)?.name || "Unknown",
          remaining: stockMap[(a.itemId as any)?._id?.toString()] || 0,
        })),
      };
    });
  }

  // ── GROUP E: Admin Reviews Summary ──────────────────────────────────────────
  // Excellent / Good / Bad counts + average rating — Cache 5 min
  async getAdminReviews(branchId: string, start: string, end: string) {
    const key = this.cacheKey("admin-reviews", branchId, `${start}:${end}`);
    return this.getOrSet(key, 300, async () => {
      const branchOid = new Types.ObjectId(branchId);
      const filter: any = {
        branchId: branchOid,
        rating: { $exists: true, $ne: null },
        createdAt: { $gte: new Date(start), $lte: new Date(end) },
      };

      const ratingGroups = await this.reviewModel.aggregate([
        { $match: filter },
        { $group: { _id: "$rating", count: { $sum: 1 } } },
      ]);

      const counts: Record<string, number> = { Excellent: 0, Good: 0, Bad: 0 };
      ratingGroups.forEach((g) => {
        if (g._id) counts[g._id] = g.count;
      });
      const total = counts.Excellent + counts.Good + counts.Bad;

      // Average rating: Excellent=5, Good=4, Bad=3
      const weightedSum =
        counts.Excellent * 5 + counts.Good * 4 + counts.Bad * 3;
      const averageRating = total > 0 ? +(weightedSum / total).toFixed(2) : 0;

      const pct = (v: number) =>
        total > 0 ? +((v / total) * 100).toFixed(2) : 0;
      return {
        total,
        excellent: {
          count: counts.Excellent,
          percentage: pct(counts.Excellent),
        },
        good: { count: counts.Good, percentage: pct(counts.Good) },
        bad: { count: counts.Bad, percentage: pct(counts.Bad) },
        averageRating,
      };
    });
  }

  // ── Helper: Get Ongoing Treatments for Doctor ──────────────────────────────
  // Fetches treatment plans with status 'In Progress' from treatmentplans collection,
  // filtered by branchId, doctorId, and date range, then joins patient info via Treatment.
  private async getOngoingTreatments(
    branchId: string,
    doctorId: string | null,
    startDate: Date,
    endDate: Date,
    search?: string,
  ) {
    const branchOid = new Types.ObjectId(branchId);

    const query: any = {
      branchId: { $in: [branchOid, branchId] },
      status: "In Progress",
      createdAt: { $gte: startDate, $lte: endDate },
    };

    if (doctorId) {
      const doctorOid = new Types.ObjectId(doctorId);
      query.doctorId = { $in: [doctorOid, doctorId] };
    }

    // If search term is provided, filter by matching patients
    if (search && search.trim()) {
      const matchingPatients = await this.patientModel
        .find({
          branchId: { $in: [branchOid, branchId] },
          $or: [
            { patientName: { $regex: search.trim(), $options: "i" } },
            { phone: { $regex: search.trim(), $options: "i" } },
            { pid: { $regex: search.trim(), $options: "i" } },
          ],
        })
        .select("_id")
        .lean();

      if (matchingPatients.length === 0) return [];

      const patientIds = matchingPatients.flatMap((p) => [
        p._id,
        p._id.toString(),
      ]);
      const treatmentsMatchingPatients = await this.treatmentModel
        .find({
          patientId: { $in: patientIds },
          branchId: { $in: [branchOid, branchId] },
          isDelete: { $ne: true },
        })
        .select("_id")
        .lean();

      if (treatmentsMatchingPatients.length === 0) return [];

      query.treatmentId = {
        $in: treatmentsMatchingPatients.flatMap((t) => [
          t._id,
          t._id.toString(),
        ]),
      };
    }

    const inProgressPlans = await this.treatmentPlanModel
      .find(query)
      .sort({ createdAt: -1 })
      .limit(5)
      .lean();

    if (inProgressPlans.length === 0) {
      return [];
    }

    // Get unique treatment IDs from the plans
    const treatmentIds = [
      ...new Set(
        inProgressPlans.map((plan: any) => plan.treatmentId?.toString()),
      ),
    ].filter(Boolean);

    if (treatmentIds.length === 0) {
      return [];
    }

    // Fetch treatments with patient info
    const treatments = await this.treatmentModel
      .find({
        _id: { $in: treatmentIds.map((id: string) => new Types.ObjectId(id)) },
        isDelete: { $ne: true },
      })
      .populate("patientId", "patientName")
      .lean();

    return treatments.map((treatment: any) => {
      const treatmentPlans = inProgressPlans.filter(
        (plan: any) =>
          plan.treatmentId?.toString() === treatment._id?.toString(),
      );
      const currentPlan = treatmentPlans[0];
      return {
        _id: treatment._id,
        patientId: treatment.patientId?._id?.toString() || "",
        patientName: treatment.patientId?.patientName || "Unknown",
        treatmentName: currentPlan?.procedure?.name || "General Treatment",
        currentStage: currentPlan?.status || "In Progress",
        planCount: treatmentPlans.length,
      };
    });
  }

  // ── GROUP F: Doctor Overview ─────────────────────────────────────────────────
  // 4 stat cards + summary + patients
  async getDoctorOverview(
    branchId: string,
    userId: string | null,
    start: string,
    end: string,
    query?: any,
  ) {
    const doctorId = userId?.toString() || null;
    const hasDoctor = !!doctorId;
    const startDate = new Date(start);
    const endDate = new Date(end);
    const branchFilter = { $in: [new Types.ObjectId(branchId), branchId] };
    const prevRange = this.getPrevRange(start, end);
    const prevDateRange = { dateString: prevRange };
    const prevCreatedRange = { createdAt: prevRange };

    const page = parseInt(query?.page) || 1;
    const limit = parseInt(query?.limit) || 10;
    const skip = (page - 1) * limit;
    const search = query?.search || "";
    const filterStatus = query?.status || "";
    const filterRecalled = query?.recalled || "";

    // Global filters for both current and previous period stats
    let searchPatientIds: any[] = [];
    let searchTreatmentIds: any[] = [];
    let hasGlobalSearch = false;

    if (search && search.trim()) {
      hasGlobalSearch = true;
      const term = search.trim();
      const matchingPatients = await this.patientModel
        .find({
          branchId: branchFilter,
          $or: [
            { patientName: { $regex: term, $options: "i" } },
            { phone: { $regex: term, $options: "i" } },
            { pid: { $regex: term, $options: "i" } },
          ],
        })
        .select("_id")
        .lean();

      searchPatientIds = matchingPatients.flatMap((p) => [
        p._id,
        p._id.toString(),
      ]);
      if (searchPatientIds.length > 0) {
        const matchingTreatments = await this.treatmentModel
          .find({
            patientId: { $in: searchPatientIds },
            branchId: branchFilter,
            isDelete: { $ne: true },
          })
          .select("_id")
          .lean();
        searchTreatmentIds = matchingTreatments.flatMap((t) => [
          t._id,
          t._id.toString(),
        ]);
      }
    }

    // Helper for adding search filters to queries
    const withSearch = (q: any) => {
      if (!hasGlobalSearch) return q;
      if (searchPatientIds.length === 0) return { ...q, _id: null }; // Force no result
      return { ...q, patientId: { $in: searchPatientIds } };
    };

    // Helper for adding search filters to treatment-plan queries
    const withSearchPlans = (q: any) => {
      if (!hasGlobalSearch) return q;
      if (searchTreatmentIds.length === 0) return { ...q, _id: null }; // Force no result
      return { ...q, treatmentId: { $in: searchTreatmentIds } };
    };

    const todayStart = new Date(new Date().setHours(0, 0, 0, 0));

    const isSearchOnly = !!(search && search.trim());
    const tableFilters: any[] = [];
    if (filterStatus && filterStatus !== "All") {
      const mapping = { "Check-in": "Check In" };
      tableFilters.push({ $eq: ["$status", mapping[filterStatus] || filterStatus] });
    }
    if (filterRecalled === "true") tableFilters.push({ $eq: ["$recalled", true] });
    else if (filterRecalled === "false") tableFilters.push({ $eq: ["$recalled", false] });

    if (isSearchOnly) {
      const tableQuery: any = {
        branchId: branchFilter,
        ...(hasDoctor ? { doctor: doctorId } : {}),
        dateString: { $gte: startDate, $lte: endDate },
      };
      if (filterStatus && filterStatus !== "All") {
        const mapping = { "Check-in": "Check In" };
        tableQuery.status = mapping[filterStatus] || filterStatus;
      }
      if (filterRecalled === "true") tableQuery.recalled = true;
      else if (filterRecalled === "false") tableQuery.recalled = false;

      const filteredTableQuery = withSearch(tableQuery);

      const [data, total, doctorInfo] = await Promise.all([
        this.appointmentModel
          .find(filteredTableQuery)
          .populate(
            "patientId",
            "patientName age gender pid phone appointments due",
          )
          .sort({ dateString: -1 })
          .skip(skip)
          .limit(limit)
          .lean(),
        this.appointmentModel.countDocuments(filteredTableQuery),
        hasDoctor ? this.teamModel.findOne({ userId: doctorId }).select("colour name").lean() : Promise.resolve(null),
      ]);

      // Build per-appointment doctor color/name maps
      const drColorMap: Record<string, string> = {};
      const drNameMap: Record<string, string> = {};
      if (hasDoctor && doctorInfo) {
        drColorMap[doctorId!] = (doctorInfo as any).colour || "";
        drNameMap[doctorId!] = (doctorInfo as any).name || "";
      } else if (!hasDoctor) {
        const uids = [...new Set(data.map((a: any) => a.doctor?.toString()).filter(Boolean))] as string[];
        if (uids.length > 0) {
          const oids: Types.ObjectId[] = [];
          for (const id of uids) { try { oids.push(new Types.ObjectId(id)); } catch {} }
          const teams = await this.teamModel.find({ userId: { $in: [...oids, ...uids] } }).select("userId colour name").lean();
          teams.forEach((t: any) => {
            const uid = t.userId?.toString();
            if (uid) {
              if (t.colour && !drColorMap[uid]) drColorMap[uid] = t.colour;
              if (t.name && !drNameMap[uid]) drNameMap[uid] = t.name;
            }
          });
        }
      }

      const mappedAppointments = data.map((apt: any) => {
        let mappedStatus = "Pending";
        if (apt.status === "Check In") mappedStatus = "Checked In";
        else if (apt.status === "In process") mappedStatus = "In Process";
        else if (apt.status === "Completed") mappedStatus = "Completed";
        else if (apt.status === "Cancelled") mappedStatus = "Cancelled";

        const doctorUid = apt.doctor?.toString() || "";
        const rawDrName = drNameMap[doctorUid] || apt.doctorName || "";
        return {
          id: apt._id,
          patientId: apt.patientId?._id?.toString() || "",
          pid: apt.patientId?.pid || "",
          name: apt.patientId?.patientName || "Unknown",
          date: apt.dateString
            ? new Date(apt.dateString).toLocaleDateString("en-GB", {
                day: "numeric",
                month: "short",
                year: "numeric",
              })
            : "",
          time: apt.dateString
            ? new Date(apt.dateString).toLocaleTimeString("en-US", {
                hour: "numeric",
                minute: "2-digit",
                hour12: true,
              })
            : "",
          phone: apt.patientId?.phone || "-",
          token: apt.token || "-",
          age: apt.patientId?.age?.toString() || "-",
          gender: apt.patientId?.gender || "-",
          status: mappedStatus as any,
          isNew: apt.patientId && apt.patientId.appointments ? apt.patientId.appointments.length <= 1 : false,
          avatarColor: ["#FFA200", "#009AFF", "#E051BC"][Math.floor(Math.random() * 3)],
          recalled: apt.recalled || false,
          notes: apt.notes || "",
          due: apt.patientId?.due || 0,
          doctorColor: drColorMap[doctorUid] || null,
          doctorName: rawDrName ? (/^dr\.?\s/i.test(rawDrName) ? rawDrName : `Dr. ${rawDrName}`) : "",
        };
      });

      return {
        appointments: mappedAppointments,
        appointmentsTotalCount: total,
        doctorColor: (doctorInfo as any)?.colour || null,
        IsSearch: true,
      } as any;
    }

    const [
      appointmentStats,
      earningsAgg,
      activePatients,
      newPatients,
      recentAppointmentsResult,
      followUpsRaw,
      ongoingRaw,
      totalOngoingCount,
      prevEarningsAgg,
      doctorInfo,
    ] = await Promise.all([
      this.appointmentModel.aggregate([
        {
          $match: withSearch({
            branchId: branchFilter,
            ...(hasDoctor ? { doctor: doctorId } : {}),
            $or: [
              { dateString: { $gte: startDate, $lte: endDate } },
              { dateString: { $gte: (prevRange as any).$gte, $lte: (prevRange as any).$lte } },
            ],
          }),
        },
        {
          $group: {
            _id: null,
            total: { $sum: { $cond: [{ $and: [{ $gte: ["$dateString", startDate] }, { $lte: ["$dateString", endDate] }] }, 1, 0] } },
            checkIn: { $sum: { $cond: [{ $and: [{ $gte: ["$dateString", startDate] }, { $lte: ["$dateString", endDate] }, { $in: ["$status", ["Check In", "Completed", "In process"]] }] }, 1, 0] } },
            followUps: { $sum: { $cond: [{ $and: [{ $gte: ["$dateString", startDate] }, { $lte: ["$dateString", endDate] }, { $eq: ["$recalled", true] }] }, 1, 0] } },
            completed: { $sum: { $cond: [{ $and: [{ $gte: ["$dateString", startDate] }, { $lte: ["$dateString", endDate] }, { $eq: ["$status", "Completed"] }] }, 1, 0] } },
            inProcess: { $sum: { $cond: [{ $and: [{ $gte: ["$dateString", startDate] }, { $lte: ["$dateString", endDate] }, { $eq: ["$status", "In process"] }] }, 1, 0] } },
            cancelled: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $gte: ["$dateString", startDate] },
                      { $lte: ["$dateString", endDate] },
                      {
                        $or: [
                          { $eq: ["$status", "Cancelled"] },
                          { $and: [{ $eq: ["$status", "Pending"] }, { $lt: ["$dateString", todayStart] }] },
                        ],
                      },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
            prevTotal: { $sum: { $cond: [{ $and: [{ $gte: ["$dateString", (prevRange as any).$gte] }, { $lte: ["$dateString", (prevRange as any).$lte] }] }, 1, 0] } },
            prevFollowUps: { $sum: { $cond: [{ $and: [{ $gte: ["$dateString", (prevRange as any).$gte] }, { $lte: ["$dateString", (prevRange as any).$lte] }, { $eq: ["$recalled", true] }] }, 1, 0] } },
            prevCancelled: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $gte: ["$dateString", (prevRange as any).$gte] },
                      { $lte: ["$dateString", (prevRange as any).$lte] },
                      {
                        $or: [
                          { $eq: ["$status", "Cancelled"] },
                          { $and: [{ $eq: ["$status", "Pending"] }, { $lt: ["$dateString", todayStart] }] },
                        ],
                      },
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
            tableTotal: {
              $sum: {
                $cond: [
                  {
                    $and: [
                      { $gte: ["$dateString", startDate] },
                      { $lte: ["$dateString", endDate] },
                      ...(tableFilters.length > 0 ? tableFilters : [{ $literal: true }]),
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
          },
        },
      ]).then((res) => res[0] || { total: 0, checkIn: 0, followUps: 0, completed: 0, inProcess: 0, cancelled: 0, prevTotal: 0, prevFollowUps: 0, prevCancelled: 0, tableTotal: 0 }),
      this.invoiceModel.aggregate([
        {
          $match: withSearch({
            ...this.liveInvoiceBase(branchId),
            createdAt: { $gte: startDate, $lte: endDate },
          }),
        },
        {
          $lookup: {
            from: "appointments",
            localField: "appointmentId",
            foreignField: "_id",
            as: "apt",
          },
        },
        { $unwind: { path: "$apt", preserveNullAndEmptyArrays: true } },
        ...(hasDoctor ? [{ $match: { "apt.doctor": doctorId } }] : []),
        { $group: { _id: null, total: { $sum: "$receivedAmount" } } },
        { $project: { total: { $round: ["$total", 2] } } },
      ]),
      this.appointmentModel
        .aggregate([
          { $match: withSearch({ branchId: branchFilter, ...(hasDoctor ? { doctor: doctorId } : {}) }) },
          { $group: { _id: "$patientId" } },
          { $count: "count" },
        ])
        .then((res) => res[0]?.count || 0),
      this.appointmentModel
        .aggregate([
          { $match: withSearch({ branchId: branchFilter, ...(hasDoctor ? { doctor: doctorId } : {}) }) },
          { $group: { _id: "$patientId" } },
          {
            $lookup: {
              from: "patients",
              localField: "_id",
              foreignField: "_id",
              as: "p",
            },
          },
          { $unwind: "$p" },
          { $match: { "p.createdAt": { $gte: startDate, $lte: endDate } } },
          { $count: "count" },
        ])
        .then((res) => res[0]?.count || 0),
      // Table query with search + status/recalled filters
      (async () => {
        if (hasGlobalSearch && searchPatientIds.length === 0) {
          return { data: [], total: 0 };
        }

        const tableQuery: any = {
          branchId: branchFilter,
          ...(hasDoctor ? { doctor: doctorId } : {}),
          dateString: { $gte: startDate, $lte: endDate },
        };

        if (filterStatus && filterStatus !== "All") {
          const mapping = { "Check-in": "Check In" };
          tableQuery.status = mapping[filterStatus] || filterStatus;
        }

        if (filterRecalled === "true") tableQuery.recalled = true;
        else if (filterRecalled === "false") tableQuery.recalled = false;

        const data = await this.appointmentModel
          .find(withSearch(tableQuery))
          .populate(
            "patientId",
            "patientName age gender pid phone appointments due",
          )
          .sort({ dateString: -1 })
          .skip(skip)
          .limit(limit)
          .lean();

        return { data, total: 0 }; // total is now handled by appointmentStats
      })(),
      this.appointmentModel
        .find(
          withSearch({
            branchId: branchFilter,
            ...(hasDoctor ? { doctor: doctorId } : {}),
            recalled: true,
            dateString: { $gte: startDate, $lte: endDate },
          }),
        )
        .populate("patientId", "patientName")
        .sort({ dateString: 1 })
        .limit(10)
        .lean(),
      // Fetch highlights for list (limited to 5)
      this.getOngoingTreatments(branchId, doctorId, startDate, endDate, search),
      // Total count for stat cards
      this.treatmentPlanModel.countDocuments(
        withSearchPlans({
          branchId: { $in: [new Types.ObjectId(branchId), branchId] },
          ...(hasDoctor ? { doctorId: { $in: [new Types.ObjectId(doctorId!), doctorId] } } : {}),
          status: "In Progress",
          createdAt: { $gte: startDate, $lte: endDate },
        }),
      ),
      // prev period
      this.invoiceModel.aggregate([
        {
          $match: withSearch({
            ...this.liveInvoiceBase(branchId),
            ...prevCreatedRange,
          }),
        },
        {
          $lookup: {
            from: "appointments",
            localField: "appointmentId",
            foreignField: "_id",
            as: "apt",
          },
        },
        { $unwind: { path: "$apt", preserveNullAndEmptyArrays: true } },
        ...(hasDoctor ? [{ $match: { "apt.doctor": doctorId } }] : []),
        { $group: { _id: null, total: { $sum: "$receivedAmount" } } },
        { $project: { total: { $round: ["$total", 2] } } },
      ]),
      hasDoctor ? this.teamModel.findOne({ userId: doctorId }).select("colour name").lean() : Promise.resolve(null),
    ]);

    const totalAppointments = appointmentStats.total;
    const checkInCount = appointmentStats.checkIn;
    const followUps = appointmentStats.followUps;
    const cancelledCount = appointmentStats.cancelled;
    const completedCount = appointmentStats.completed;
    const inProcessCount = appointmentStats.inProcess;
    const prevAppointments = appointmentStats.prevTotal;
    const prevFollowUps = appointmentStats.prevFollowUps;
    const prevCancelled = appointmentStats.prevCancelled;

    const recentAppointments = (recentAppointmentsResult as any).data || [];
    const totalFilteredAppointments = appointmentStats.tableTotal;

    // Build per-appointment doctor color/name maps
    const drColorMap: Record<string, string> = {};
    const drNameMap: Record<string, string> = {};
    if (hasDoctor && doctorInfo) {
      drColorMap[doctorId!] = (doctorInfo as any).colour || "";
      drNameMap[doctorId!] = (doctorInfo as any).name || "";
    } else if (!hasDoctor && recentAppointments.length > 0) {
      const uids = [...new Set(recentAppointments.map((a: any) => a.doctor?.toString()).filter(Boolean))] as string[];
      if (uids.length > 0) {
        const oids: Types.ObjectId[] = [];
        for (const id of uids) { try { oids.push(new Types.ObjectId(id)); } catch {} }
        const teams = await this.teamModel.find({ userId: { $in: [...oids, ...uids] } }).select("userId colour name").lean();
        teams.forEach((t: any) => {
          const uid = t.userId?.toString();
          if (uid) {
            if (t.colour && !drColorMap[uid]) drColorMap[uid] = t.colour;
            if (t.name && !drNameMap[uid]) drNameMap[uid] = t.name;
          }
        });
      }
    }

    const trend = (curr: number, prev: number) =>
      prev > 0
        ? +(((curr - prev) / prev) * 100).toFixed(2)
        : curr > 0
          ? 100
          : 0;

    const mappedAppointments = recentAppointments.map((apt: any) => {
      let mappedStatus = "Pending";
      if (apt.status === "Check In") mappedStatus = "Checked In";
      else if (apt.status === "In process") mappedStatus = "In Process";
      else if (apt.status === "Completed") mappedStatus = "Completed";
      else if (apt.status === "Cancelled") mappedStatus = "Cancelled";

      const doctorUid = apt.doctor?.toString() || "";
      const rawDrName = drNameMap[doctorUid] || apt.doctorName || "";
      return {
        id: apt._id,
        patientId: apt.patientId?._id?.toString() || "",
        pid: apt.patientId?.pid || "",
        name: apt.patientId?.patientName || "Unknown",
        date: apt.dateString
          ? new Date(apt.dateString).toLocaleDateString("en-GB", {
              day: "numeric",
              month: "short",
              year: "numeric",
            })
          : "",
        time: apt.dateString
          ? new Date(apt.dateString).toLocaleTimeString("en-US", {
              hour: "numeric",
              minute: "2-digit",
              hour12: true,
            })
          : "",
        phone: apt.patientId?.phone || "-",
        token: apt.token || "-",
        age: apt.patientId?.age?.toString() || "-",
        gender: apt.patientId?.gender || "-",
        status: mappedStatus as any,
        isNew: apt.patientId && apt.patientId.appointments ? apt.patientId.appointments.length <= 1 : false,
        avatarColor: ["#FFA200", "#009AFF", "#E051BC"][Math.floor(Math.random() * 3)],
        recalled: apt.recalled || false,
        notes: apt.notes || "",
        due: apt.patientId?.due || 0,
        doctorColor: drColorMap[doctorUid] || null,
        doctorName: rawDrName ? (/^dr\.?\s/i.test(rawDrName) ? rawDrName : `Dr. ${rawDrName}`) : "",
      };
    });

    const followUpsList = followUpsRaw.map((apt: any) => {
      const aptDate = apt.dateString ? new Date(apt.dateString) : new Date();
      const now = new Date();
      const diffMs = aptDate.getTime() - now.getTime();
      const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));

      let status = "dueToday";
      let statusText = "Due Today";
      if (diffDays < 0) {
        status = "overdue";
        statusText = `${Math.abs(diffDays)} days overdue`;
      } else if (diffDays === 1) {
        status = "dueTomorrow";
        statusText = "Due tomorrow";
      } else if (diffDays > 1) {
        status = "dueTomorrow"; // use same css class for future
        statusText = `In ${diffDays} days`;
      }

      return {
        id: apt._id,
        name: apt.patientId?.patientName || "Unknown",
        treatment: apt.notes || "Consultation",
        status,
        statusText,
      };
    });

    const ongoingTreatmentsList = ongoingRaw.map((treatment: any) => ({
      id: treatment._id,
      patientId: treatment.patientId,
      patientName: treatment.patientName,
      treatmentName: treatment.treatmentName,
      currentStage: treatment.currentStage,
    }));

    const prevEarnings = prevEarningsAgg[0]?.total || 0;
    const currentEarnings = earningsAgg[0]?.total || 0;

    return {
      statCards: {
        appointments: totalAppointments,
        ongoingTreatments: totalOngoingCount,
        followUps,
        missedAppointments: cancelledCount,
      },
      trendCards: {
        appointments: trend(totalAppointments, prevAppointments),
        followUps: trend(followUps, prevFollowUps),
        missedAppointments: trend(cancelledCount, prevCancelled),
        earningsEarned: trend(currentEarnings, prevEarnings),
      },
      summary: {
        totalCasesHandled: totalAppointments,
        earningsEarned: currentEarnings,
      },
      patientSummary: { activePatients, newPatients },
      statusCounts: {
        all: totalAppointments,
        checkIn: checkInCount,
        completed: completedCount,
        inProcess: inProcessCount,
      },
      doctorColor: (doctorInfo as any)?.colour || null,
      appointments: mappedAppointments,
      appointmentsTotalCount: totalFilteredAppointments,
      followUpsList,
      ongoingTreatmentsList,
    };
  }

  // ── GROUP G: Doctor Charts ───────────────────────────────────────────────────
  // Monthly earnings trend + cases by type
  async getDoctorCharts(
    branchId: string,
    userId: string | null,
    year: number,
    start?: string,
    end?: string,
  ) {
    const doctorId = userId?.toString() || null;
    const hasDoctor = !!doctorId;
    const branchFilter = { $in: [new Types.ObjectId(branchId), branchId] };
    const yearStart = new Date(`${year}-01-01T00:00:00.000Z`);
    const yearEnd = new Date(`${year}-12-31T23:59:59.999Z`);
    const dateStart = start ? new Date(start) : yearStart;
    const dateEnd = end ? new Date(end) : yearEnd;

    let labels: string[] = [];
    let revenueData: number[] = [];

    const branchOidForCharts = new Types.ObjectId(branchId);

    const [appointmentsByType, invoicesRaw] = await Promise.all([
      // Cases by treatment type: aggregate from treatmentplans by procedure.name
      // branchId/doctorId stored as strings in the collection – match both forms
      this.treatmentPlanModel.aggregate([
        {
          $match: {
            branchId: { $in: [branchOidForCharts, branchId] },
            ...(hasDoctor ? { doctorId: { $in: [new Types.ObjectId(doctorId!), doctorId] } } : {}),
            createdAt: { $gte: dateStart, $lte: dateEnd },
          },
        },
        {
          $group: {
            _id: { $ifNull: ["$procedure.name", "General"] },
            count: { $sum: 1 },
          },
        },
        { $sort: { count: -1 } },
        { $limit: 5 },
      ]),
      start && end
        ? this.invoiceModel.aggregate([
            {
              $match: {
                ...this.liveInvoiceBase(branchId),
                createdAt: { $gte: dateStart, $lte: dateEnd },
              },
            },
            {
              $lookup: {
                from: "appointments",
                localField: "appointmentId",
                foreignField: "_id",
                as: "apt",
              },
            },
            { $unwind: { path: "$apt", preserveNullAndEmptyArrays: true } },
            ...(hasDoctor ? [{ $match: { "apt.doctor": doctorId } }] : []),
          ])
        : Promise.resolve([]),
    ]);

    if (start && end) {
      const buckets = this.buildWeeklyBuckets(start, end, invoicesRaw, [] ,[]);
      labels = buckets.labels;
      revenueData = buckets.revenue;
    } else {
      const monthlyEarnings = await this.invoiceModel.aggregate([
        {
          $match: {
            ...this.liveInvoiceBase(branchId),
            createdAt: { $gte: dateStart, $lte: dateEnd },
          },
        },
        {
          $lookup: {
            from: "appointments",
            localField: "appointmentId",
            foreignField: "_id",
            as: "apt",
          },
        },
        { $unwind: { path: "$apt", preserveNullAndEmptyArrays: true } },
        ...(hasDoctor ? [{ $match: { "apt.doctor": doctorId } }] : []),
        {
          $group: {
            _id: { $month: "$createdAt" },
            total: { $sum: "$receivedAmount" },
          },
        },
        { $project: { total: { $round: ["$total", 2] } } },
        { $sort: { _id: 1 } },
      ]);

      labels = [
        "Jan",
        "Feb",
        "Mar",
        "Apr",
        "May",
        "Jun",
        "Jul",
        "Aug",
        "Sep",
        "Oct",
        "Nov",
        "Dec",
      ];
      const earningsMap: Record<number, number> = {};
      monthlyEarnings.forEach((m) => {
        earningsMap[m._id] = m.total;
      });
      revenueData = labels.map((_, i) => earningsMap[i + 1] || 0);
    }

    const totalCases = appointmentsByType.reduce((s, t) => s + t.count, 0);

    return {
      earningTrend: {
        labels,
        data: revenueData,
      },
      casesByTreatmentType: appointmentsByType.map((t) => ({
        label: t._id,
        count: t.count,
        percentage:
          totalCases > 0 ? +((t.count / totalCases) * 100).toFixed(2) : 0,
      })),
    };
  }

  // ── GROUP H: Nurse Overview ──────────────────────────────────────────────────
  // 4 stat cards + data tables
  async getNurseOverview(branchId: string, start: string, end: string, options: any = {}) {
    const startDate = new Date(start);
    const endDate = new Date(end);
    const branchFilter = { $in: [new Types.ObjectId(branchId), branchId] };
    const branchOid = new Types.ObjectId(branchId);

    const page = parseInt(options.page || "1") || 1;
    const limit = parseInt(options.limit || "5") || 5;
    const skip = (page - 1) * limit;

    const baseQuery: any = {
      branchId: branchFilter,
      dateString: { $gte: startDate, $lte: endDate },
    };

    // Add filters from options
    if (options.status) {
      baseQuery.status = options.status;
    }
    if (options.recalled !== undefined && options.recalled !== "") {
      baseQuery.recalled = options.recalled === "true";
    }
    if (options.doctorId) {
      baseQuery.doctor = options.doctorId;
    }

    let hasSearch = false;
    let searchPatientIds: any[] = [];

    if (options.search && options.search.trim()) {
      hasSearch = true;
      const term = options.search.trim();
      const patients = await this.patientModel
        .find({
          branchId: branchFilter,
          $or: [
            { patientName: { $regex: term, $options: "i" } },
            { phone: { $regex: term, $options: "i" } },
            { pid: { $regex: term, $options: "i" } },
          ],
        })
        .select("_id")
        .lean();
      searchPatientIds = patients.flatMap((p) => [p._id, p._id.toString()]);
    }

    const withSearch = (q: any) => {
      if (!hasSearch) return q;
      if (searchPatientIds.length === 0) return { ...q, _id: null };
      return { ...q, patientId: { $in: searchPatientIds } };
    };

    const isSearchOnly = !!(options.search && options.search.trim());

    if (isSearchOnly) {
      const tableQuery = withSearch({ ...baseQuery });
      const [data, total] = await Promise.all([
        this.appointmentModel
          .find(tableQuery)
          .populate(
            "patientId",
            "patientName age gender appointments pid phone due",
          )
          .sort({ dateString: -1 })
          .skip(skip)
          .limit(limit)
          .lean(),
        this.appointmentModel.countDocuments(tableQuery),
      ]);

      // Batch-lookup doctor details for the search results
      const doctorStringIds = [
        ...new Set(
          data
            .map((apt: any) => (apt.doctor || apt.doctorId)?.toString())
            .filter(Boolean),
        ),
      ] as string[];

      const doctorOids: Types.ObjectId[] = [];
      for (const id of doctorStringIds) {
        try {
          doctorOids.push(new Types.ObjectId(id));
        } catch {
          /* skip */
        }
      }

      const doctorTeams = await this.teamModel
        .find({ userId: { $in: [...doctorOids, ...doctorStringIds] } })
        .select("userId colour name")
        .lean();

      const doctorColorMap: Record<string, string> = {};
      const doctorNameMap: Record<string, string> = {};
      doctorTeams.forEach((t: any) => {
        const uid = t.userId?.toString();
        if (uid) {
          if (t.colour && !doctorColorMap[uid]) doctorColorMap[uid] = t.colour;
          if (t.name && !doctorNameMap[uid]) doctorNameMap[uid] = t.name;
        }
      });

      const mappedAppointments = data.map((apt: any) => {
        let mappedStatus = "Pending";
        if (apt.status === "Check In") mappedStatus = "Checked In";
        else if (apt.status === "In process") mappedStatus = "In Process";
        else if (apt.status === "Completed") mappedStatus = "Completed";
        else if (apt.status === "Cancelled") mappedStatus = "Cancelled";

        const doctorUid = (apt.doctor || apt.doctorId)?.toString() || "";
        return {
          id: apt._id,
          isNew:
            apt.patientId && apt.patientId.appointments
              ? apt.patientId.appointments.length <= 1
              : false,
          patientId: apt.patientId?._id?.toString() || "",
          name: apt.patientId?.patientName || "Unknown",
          pid: apt.patientId?.pid || "",
          phone: apt.patientId?.phone || "-",
          token: apt.token || "-",
          date: apt.dateString
            ? new Date(apt.dateString).toLocaleDateString("en-GB", {
                day: "numeric",
                month: "short",
                year: "numeric",
              })
            : "",
          time: apt.dateString
            ? new Date(apt.dateString).toLocaleTimeString("en-US", {
                hour: "numeric",
                minute: "2-digit",
                hour12: true,
              })
            : "",
          age: apt.patientId?.age?.toString() || "-",
          gender: apt.patientId?.gender || "-",
          doctor: (() => {
            const rawName =
              doctorNameMap[doctorUid] || apt.doctorName || "Unknown";
            if (rawName === "Unknown") return rawName;
            return /^dr\.?\s/i.test(rawName) ? rawName : `Dr. ${rawName}`;
          })(),
          doctorColor: doctorColorMap[doctorUid] || null,
          status: mappedStatus,
          recalled: apt.recalled || false,
          notes: apt.notes || "",
          due: apt.patientId?.due || 0,
        };
      });

      return {
        appointments: mappedAppointments,
        appointmentsTotalCount: total,
        isSearch: true,
        IsSearch: true,
      } as any;
    }

    const todayStart = new Date(new Date().setHours(0, 0, 0, 0));
    const appointmentQuery = withSearch({ ...baseQuery });

    const nurseTableFilters: any[] = [];
    if (options.status) {
      nurseTableFilters.push({ $eq: ["$status", options.status] });
    }
    if (options.recalled !== undefined && options.recalled !== "") {
      nurseTableFilters.push({
        $eq: ["$recalled", options.recalled === "true"],
      });
    }
    if (options.doctorId) {
      nurseTableFilters.push({ $eq: ["$doctor", options.doctorId] });
    }

    const [
      nurseStats,
      pendingPayments,
      recentAppointments,
      recentPatients,
      recentInvoices,
      lowStockAlerts,
      topItems,
    ] = await Promise.all([
      this.appointmentModel
        .aggregate([
          {
            $match: withSearch({
              branchId: branchFilter,
              dateString: { $gte: startDate, $lte: endDate },
            }),
          },
          {
            $group: {
              _id: null,
              total: { $sum: 1 },
              walkIns: {
                $sum: { $cond: [{ $in: ["$status", ["Check In", "Completed", "In process"]] }, 1, 0] },
              },
              checkIn: {
                $sum: { $cond: [{ $in: ["$status", ["Check In", "Completed", "In process"]] }, 1, 0] },
              },
              completed: {
                $sum: { $cond: [{ $eq: ["$status", "Completed"] }, 1, 0] },
              },
              inProcess: {
                $sum: { $cond: [{ $eq: ["$status", "In process"] }, 1, 0] },
              },
              noShows: {
                $sum: {
                  $cond: [
                    {
                      $or: [
                        { $eq: ["$status", "Cancelled"] },
                        {
                          $and: [
                            { $eq: ["$status", "Pending"] },
                            { $lt: ["$dateString", todayStart] },
                          ],
                        },
                      ],
                    },
                    1,
                    0,
                  ],
                },
              },
              tableTotal: {
                $sum: {
                  $cond: [
                    {
                      $and:
                        nurseTableFilters.length > 0
                          ? nurseTableFilters
                          : [{ $literal: true }],
                    },
                    1,
                    0,
                  ],
                },
              },
            },
          },
        ])
        .then(
          (res) =>
            res[0] || { total: 0, walkIns: 0, checkIn: 0, completed: 0, inProcess: 0, noShows: 0, tableTotal: 0 },
        ),
      this.invoiceModel.countDocuments(
        withSearch({
          ...this.liveInvoiceBase(branchId),
          createdAt: { $gte: startDate, $lte: endDate },
          dueAmount: { $gt: 0 },
        }),
      ),
      this.appointmentModel
        .find(appointmentQuery)
        .populate(
          "patientId",
          "patientName age gender appointments pid phone due",
        )
        .sort({ dateString: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      this.patientModel
        .find({ branchId, createdAt: { $gte: startDate, $lte: endDate } })
        .sort({ createdAt: -1 })
        .limit(3)
        .lean(),
      this.invoiceModel
        .find({
          ...this.liveInvoiceBase(branchId),
          createdAt: { $gte: startDate, $lte: endDate },
        })
        .populate("patientId", "patientName phone")
        .sort({ createdAt: -1 })
        .limit(5)
        .lean(),
      this.alertModel
        .find({
          branchId: branchOid,
          type: AlertType.LOW_STOCK,
          status: "UNREAD",
        })
        .populate("itemId", "name minStock")
        .limit(50)
        .lean(),
      this.itemModel
        .find({ branchId: branchOid })
        .sort({ minStock: -1 })
        .limit(12)
        .lean(),
    ]);

    const totalAppointments = nurseStats.total;
    const walkIns = nurseStats.walkIns;
    const checkInCount = nurseStats.checkIn;
    const completedCount = nurseStats.completed;
    const inProcessCount = nurseStats.inProcess;
    const noShows = nurseStats.noShows;
    const totalFilteredAppointments = nurseStats.tableTotal;

    const itemIds = topItems.map((i: any) => i._id);
    const stocks = await this.batchModel.aggregate([
      { $match: { branchId: branchOid, itemId: { $in: itemIds } } },
      { $group: { _id: "$itemId", total: { $sum: "$qtyAvailable" } } },
      { $project: { total: { $round: ["$total", 2] } } },
    ]);
    const stockMap: Record<string, number> = {};
    stocks.forEach((s: any) => {
      stockMap[s._id.toString()] = s.total;
    });

    // Batch-lookup doctor colours from team collection.
    // appointment.doctor is a plain String (User _id); team.userId is an ObjectId.
    // Convert to ObjectId for reliable matching (no branchId scope — doctor may be on any branch).
    const doctorStringIds = [
      ...new Set(
        recentAppointments
          .map((apt: any) => (apt.doctor || apt.doctorId)?.toString())
          .filter(Boolean),
      ),
    ] as string[];

    const doctorOids: Types.ObjectId[] = [];
    for (const id of doctorStringIds) {
      try { doctorOids.push(new Types.ObjectId(id)); } catch { /* skip non-ObjectId strings */ }
    }

    const doctorTeams = await this.teamModel
      .find({ userId: { $in: [...doctorOids, ...doctorStringIds] } })
      .select("userId colour name")
      .lean();

    const doctorColorMap: Record<string, string> = {};
    const doctorNameMap: Record<string, string> = {};
    doctorTeams.forEach((t: any) => {
      const uid = t.userId?.toString();
      if (uid) {
        if (t.colour && !doctorColorMap[uid]) doctorColorMap[uid] = t.colour;
        if (t.name && !doctorNameMap[uid]) doctorNameMap[uid] = t.name;
      }
    });

    const mappedAppointments = recentAppointments.map((apt: any) => {
      let mappedStatus = "Pending";
      if (apt.status === "Check In") mappedStatus = "Checked In";
      else if (apt.status === "In process") mappedStatus = "In Process";
      else if (apt.status === "Completed") mappedStatus = "Completed";
      else if (apt.status === "Cancelled") mappedStatus = "Cancelled";

      const doctorUid = (apt.doctor || apt.doctorId)?.toString() || "";
      return {
        id: apt._id,
        isNew: apt.patientId && apt.patientId.appointments ? apt.patientId.appointments.length <= 1 : false,
        patientId: apt.patientId?._id?.toString() || "",
        name: apt.patientId?.patientName || "Unknown",
        pid: apt.patientId?.pid || "",
        phone: apt.patientId?.phone || "-",
        token: apt.token || "-",
        date: apt.dateString
          ? new Date(apt.dateString).toLocaleDateString("en-GB", {
              day: "numeric",
              month: "short",
              year: "numeric",
            })
          : "",
        time: apt.dateString
          ? new Date(apt.dateString).toLocaleTimeString("en-US", {
              hour: "numeric",
              minute: "2-digit",
              hour12: true,
            })
          : "",
        age: apt.patientId?.age?.toString() || "-",
        gender: apt.patientId?.gender || "-",
        doctor: (() => {
          const rawName = doctorNameMap[doctorUid] || apt.doctorName || "Unknown";
          if (rawName === "Unknown") return rawName;
          return /^dr\.?\s/i.test(rawName) ? rawName : `Dr. ${rawName}`;
        })(),
        doctorColor: doctorColorMap[doctorUid] || null,
        status: mappedStatus,
        recalled: apt.recalled || false,
        notes: apt.notes || "",
        due: apt.patientId?.due || 0,
      };
    });

    const mappedPatients = recentPatients.map((p: any) => ({
      _id: p._id?.toString(),
      id: p._id?.toString(),
      name: p.patientName || "Unknown",
      phone: p.phone || "-",
      gender: p.gender || "Unknown",
      age: p.age?.toString() || "-",
      treatment: "Consultation", // Default
    }));

    const mappedBills = recentInvoices.map((inv: any) => ({
      _id: inv._id?.toString(),
      patientId:
        inv.patientId?._id?.toString() || inv.patientId?.toString() || null,
      patientName: inv.patientId?.patientName || "Unknown",
      patientPhone: inv.patientId?.phone || "-",
      amount: `₹${+(inv.totalAmount || inv.subTotal || 0).toFixed(2)}`,
      dueAmount: inv.dueAmount || 0,
    }));

    const alerts = {
      lowStockCount: lowStockAlerts.length,
      outOfStockCount: topItems.filter(
        (i: any) => (stockMap[i._id.toString()] || 0) === 0,
      ).length,
    };

    return {
      statCards: {
        appointments: totalAppointments,
        walkIns,
        checkIn: checkInCount,
        completed: completedCount,
        inProcess: inProcessCount,
        pendingPayments,
        noShows,
      },
      statusCounts: {
        all: totalFilteredAppointments,
        checkIn: checkInCount,
        completed: completedCount,
        inProcess: inProcessCount,
      },
      appointments: mappedAppointments,
      appointmentsTotalCount: totalFilteredAppointments,
      recentPatients: mappedPatients,
      recentBills: mappedBills,
      alerts,
    };
  }
}
