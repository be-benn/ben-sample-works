"use client";

import React, { useState, useRef, useEffect, useMemo } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { FiSearch } from "react-icons/fi";
import {
  Pagination,
  Spinner,
  Dropdown,
  DropdownTrigger,
  DropdownMenu,
  DropdownItem,
  Tooltip,
} from "@heroui/react";
import { IoIosArrowDown } from "react-icons/io";
import {
  IoAlertCircle,
  IoCheckmarkCircle,
  IoCloseCircle,
} from "react-icons/io5";

import { useCrud } from "@/APIs/ReactQuery";
import { useAuth } from "@/app/context/AuthContext";
import DateFilter from "@/components/Common/DateFilter/DateFilter";
import AppointmentFilter from "@/app/(dashboard)/appointments/AppointmentFilter";
import DrawerForm from "@/components/Common/DrawerForm";
import { Button } from "@heroui/button";
import { BsBank } from "react-icons/bs";
import { CiCreditCard1 } from "react-icons/ci";
import { useQueryClient } from "@tanstack/react-query";
import useToast from "@/components/Common/Toast/Toast";
import { TbRosetteDiscountCheckFilled, TbCirclePlus } from "react-icons/tb";
import AddAppointmentDrawer from "./AddAppointmentDrawer";
import {
  DateRangeKey,
  getDateRange,
} from "@/components/Common/DateAndTime/ConvertTimeAmPm";
import PatientDueTooltip from "@/components/Common/PatientDueTooltip";
import WelcomeModal from "@/components/Common/WelcomeModal";
import SetupFlowModal from "@/components/Common/SetupFlowModal";
import SetupBanner from "@/components/Common/SetupBanner";
import PlanExpiredBanner from "@/components/PlanExpiredBanner";
import EmailVerificationBanner from "@/components/Common/EmailVerificationBanner";
import { markUserVisited, finishClinicOnboarding } from "@/APIs/EndPoint";

const ROWS_OPTIONS = [5, 10, 20, 50, 100];

// Types
interface StatCardProps {
  title: string;
  value: string;
  iconBg: string;
  icon: string;
}

// Stat Card Component
const StatCard: React.FC<StatCardProps> = ({ title, value, iconBg, icon }) => {
  return (
    <div className="p-4 bg-white rounded-[12px] border border-[#E8EDF2] flex flex-col justify-between h-[103px] relative overflow-hidden hover:shadow-lg transform transition-all duration-300">
      {/* Background decoration */}
      <div className="absolute top-0 left-0 w-full h-full pointer-events-none" style={{ background: "radial-gradient(ellipse 100% 100% at 50% 0%, rgba(0,210,153,0.2) 0%, transparent 70%)" }} />
      <div className="flex items-center justify-between relative z-10">
        <span className="text-[16px] text-[#1D2D39] font-normal">{title}</span>
        <div
          className="w-7 h-[26px] rounded-[3px] flex items-center justify-center"
          style={{ backgroundColor: iconBg }}
        >
          <Image alt={title} height={16} src={icon} width={16} />
        </div>
      </div>
      <div className="relative z-10">
        <span className="text-[24px] font-semibold text-[#1D2D39]">{value}</span>
      </div>
    </div>
  );
};

// Appointment Row
interface AppointmentRowProps {
  index: number;
  id: string;
  date: string;
  time: string;
  name: string;
  pid?: string;
  phone?: string;
  token?: string | number;
  age: string;
  gender: string;
  doctor: string;
  doctorColor?: string;
  status: "Pending" | "Checked In" | "In Process" | "Completed" | "Cancelled";
  isNew?: boolean;
  recalled?: boolean;
  notes?: string;
  patientId?: string;
  due?: number;
  onStatusChange: (appointmentId: string, newStatus: string) => void;
}

const AppointmentRow: React.FC<AppointmentRowProps> = ({
  index,
  id: appointmentId,
  date,
  time,
  name,
  pid,
  phone,
  token,
  age,
  gender,
  doctor,
  doctorColor,
  status,
  isNew,
  recalled,
  notes,
  patientId,
  due,
  onStatusChange,
}) => {
  const normalizedStatus =
    status === "Checked In"
      ? "Check In"
      : status === "In Process"
        ? "In process"
        : status;

  const getDropdownStatusStyles = (s: string) => {
    switch (s) {
      case "Pending":    return { outer: "bg-white border-[#F7F2F2]", inner: "border-[1px] border-[#C8CDD9] bg-[#F7F2F2] text-[#1D2D39]" };
      case "Check In":  return { outer: "bg-white border-[#F7F2F2]", inner: "border-[1px] border-[#009AFF] bg-[#E4F4FF] text-[#1D2D39]" };
      case "In process":
      case "In Process": return { outer: "bg-white border-[#F7F2F2]", inner: "border-[1px] border-[#FFCC00] bg-[#FFFAE5] text-[#1D2D39]" };
      case "Completed":  return { outer: "bg-white border-[#F7F2F2]", inner: "border-[1px] border-[#00D299] bg-[#E1FFF7] text-[#1D2D39]" };
      case "Cancelled":  return { outer: "bg-white border-[#F7F2F2]", inner: "border-[1px] border-[#FF5823] bg-[#FFE8E0] text-[#1D2D39]" };
      default:           return { outer: "bg-white border-[#F7F2F2]", inner: "border-[1px] border-[#C8CDD9] bg-[#F7F2F2] text-[#1D2D39]" };
    }
  };

  const getStatusIcon = (s: string) => {
    switch (s) {
      case "Pending":   return <IoAlertCircle className="text-lg text-orange-500" />;
      case "Cancelled": return <IoCloseCircle className="text-lg text-red-500" />;
      case "Completed": return <IoCheckmarkCircle className="text-lg text-green-500" />;
      default:          return null;
    }
  };

  const dropdownStyles = getDropdownStatusStyles(normalizedStatus);

  return (
    <div className="flex items-center py-3 px-4 border-b border-[#F7F2F2] last:border-0 hover:bg-[#F8FAFC] transition-colors">
      <div className="w-[4%] text-[14px] text-[#1D2D39] font-normal">{index}</div>
      <div className="w-[10%] flex flex-col justify-center">
        <span className="text-[14px] text-[#1D2D39] font-medium leading-tight">{date}</span>
        <span className="text-[12px] text-[#85969F]">{time}</span>
      </div>
      <div className="w-[18%] flex gap-2 pr-2">
        <div className="w-3.5 h-3.5 rounded-[3px] mt-[3px] shrink-0" style={{ backgroundColor: doctorColor || "#FFA200" }} />
        <div className="flex flex-col overflow-hidden">
          <div className="flex items-center gap-1.5">
            <Link href={`/patients/${patientId}`}>
              <span className="text-[14px] text-[#1D2D39] font-medium truncate max-w-full capitalize transition-colors duration-200 hover:text-[#00D299]">{name}</span>
            </Link>
            <PatientDueTooltip dueAmount={due || 0} />
            {recalled ? (
              <Tooltip
                content={notes || "Recall Appointment"}
                placement="top"
                showArrow
                classNames={{
                  content: "py-2 px-3 rounded-[8px] bg-[#FFFFFF] text-black text-[12px] font-Montserrat shadow-lg",
                }}
              >
                <span className="inline-block px-[6px] py-[3px] rounded-[4px] bg-[#00D299] font-Montserrat font-semibold text-[10px] leading-[100%] capitalize text-white cursor-help">
                  Recall
                </span>
              </Tooltip>
            ) : (
              isNew && (
                <span className="text-[10px] bg-[#A0FAD6] text-[#1D2D39] px-1.5 py-0.5 rounded-full flex-shrink-0">
                  New
                </span>
              )
            )}
          </div>
          {pid && <span className="text-[12px] text-[#85969F] truncate">ID: {pid}</span>}
        </div>
      </div>
      <div className="w-[12%] text-[14px] text-[#1D2D39] font-medium pr-2">{phone || "-"}</div>
      <div className="w-[7%] text-[14px] text-[#1D2D39] font-medium pr-2">{token || "-"}</div>
      <div className="w-[9%] text-[14px] text-[#1D2D39] font-medium pr-2 uppercase">
        {gender ? gender.charAt(0) : "-"}/{age || "-"}
      </div>
      <div className="w-[15%] text-[14px] text-[#1D2D39] font-medium truncate pr-2 capitalize">{doctor}</div>
      <div className="w-[15%] pr-2">
        <Dropdown>
          <DropdownTrigger>
            <button
              className={`inline-flex items-center justify-center rounded-[7px] border-[1px] opacity-100 cursor-pointer hover:opacity-80 transition-opacity ${dropdownStyles.outer}`}
              style={{ width: "130px", height: "36px", padding: "6px 4px", gap: "8px" }}
            >
              <span
                className={`inline-flex items-center justify-center rounded-[22px] border-[1px] opacity-100 font-medium capitalize ${dropdownStyles.inner}`}
                style={{ width: "100%", height: "28px", padding: "4px 6px", gap: "4px", fontSize: "13px", lineHeight: "100%" }}
              >
                <span className="truncate">{normalizedStatus}</span>
                {getStatusIcon(normalizedStatus) || <IoIosArrowDown className="text-xs" />}
              </span>
            </button>
          </DropdownTrigger>
          <DropdownMenu
            disallowEmptySelection
            aria-label="Status selection"
            selectionMode="single"
            variant="flat"
            onSelectionChange={(keys: any) => {
              const newStatus = Array.from(keys).join("") as string;
              onStatusChange(appointmentId, newStatus);
            }}
          >
            <DropdownItem key="Pending" endContent={<IoAlertCircle className="text-lg text-orange-500" />} isDisabled={normalizedStatus === "Pending"}>Pending</DropdownItem>
            <DropdownItem key="Check In" isDisabled={normalizedStatus === "Check In"}>Check In</DropdownItem>
            <DropdownItem key="In process" isDisabled={normalizedStatus === "In process"}>In process</DropdownItem>
            <DropdownItem key="Cancelled" endContent={<IoCloseCircle className="text-lg text-red-500" />} isDisabled={normalizedStatus === "Cancelled"}>Cancelled</DropdownItem>
            <DropdownItem key="Completed" endContent={<IoCheckmarkCircle className="text-lg text-green-500" />} isDisabled={normalizedStatus === "Completed"}>Completed</DropdownItem>
          </DropdownMenu>
        </Dropdown>
      </div>
      <div className="w-[10%] flex justify-end">
        {patientId ? (
          <Link
            href={`/patients/${patientId}`}
            className="flex items-center justify-center border border-[#1D2D39] text-[#1D2D39] px-3 py-2 rounded-[8px] text-[14px] font-medium hover:bg-[#F8FAFC] transition-colors w-full max-w-[140px]"
          >
            View Patient
          </Link>
        ) : (
          <button className="border border-[#1D2D39] text-[#1D2D39] px-3 py-2 rounded-[8px] text-[14px] font-medium hover:bg-[#F8FAFC] transition-colors w-full max-w-[100px]">
            View
          </button>
        )}
      </div>
    </div>
  );
};

// Recent Patient Item
interface RecentPatientProps {
  name: string;
  gender: string;
  age: string;
  treatment: string;
  patientId?: string;
}

const RecentPatient: React.FC<RecentPatientProps> = ({ name, gender, age, treatment, patientId }) => {
  const content = (
    <>
      <div className="w-9 h-9 bg-[#00D299] rounded-[5px] flex items-center justify-center shrink-0">
        <Image 
          src="/Patient-Profile-Image.svg" 
          alt="Patient" 
          width={22} 
          height={22} 
        />
      </div>
      <div className="flex-1 truncate">
        <p className="text-[16px] font-semibold text-[#322A2A] truncate group-hover:text-[#00D299] transition-colors capitalize">{name}</p>
        <div className="flex items-center gap-3 text-[14px] text-[#64748B] truncate">
          <span>{gender?.charAt(0)?.toUpperCase()}/{age}</span>
          <span className="truncate capitalize">{treatment}</span>
        </div>
      </div>
    </>
  );

  if (patientId) {
    return (
      <Link 
        href={`/patients/${patientId}`} 
        className="group flex items-center gap-3 py-3 border-b border-[#E2E8F0] last:border-0 hover:bg-[#F8FAFC] -mx-2 px-2 rounded-[6px] transition-colors"
      >
        {content}
      </Link>
    );
  }

  return (
    <div className="flex items-center gap-3 py-3 border-b border-[#E2E8F0] last:border-0">
      {content}
    </div>
  );
};

// Bill Payment Item
interface BillPaymentProps {
  _id?: string;
  patientName: string;
  patientPhone: string;
  amount: string;
  dueAmount?: number;
  onCollect?: () => void;
}

const BillPayment: React.FC<BillPaymentProps> = ({ _id, patientName, patientPhone, amount, dueAmount = 0, onCollect }) => {
  const router = useRouter();

  return (
    <div className="flex items-center justify-between py-3 border-b border-[#E2E8F0] last:border-0 hover:bg-[#F8FAFC] -mx-2 px-2 rounded-[6px] transition-colors">
      <div className="flex-1 truncate pr-4">
        <p className="text-[16px] font-medium text-[#1D2D39] capitalize truncate">{patientName}</p>
        <p className="text-[14px] text-[#64748B] truncate">{patientPhone}</p>
      </div>
      <div className="flex items-center gap-4 shrink-0">
        <span className="text-[16px] font-medium text-[#1D2D39]">{amount}</span>
        {dueAmount <= 0 ? (
          <div className="flex items-center justify-center w-[100px] text-B1 text-[28px]">
            <TbRosetteDiscountCheckFilled />
          </div>
        ) : (
          <button 
            onClick={onCollect || (() => {
              if (_id) {
                router.push(`/invoices?pay=${_id}`);
              } else {
                router.push('/invoices');
              }
            })}
            className="bg-[#00D299] text-white px-3 py-2 rounded-[6px] text-[14px] font-medium hover:bg-[#00b386] transition-colors whitespace-nowrap w-[100px] text-center"
          >
            Collect
          </button>
        )}
      </div>
    </div>
  );
};

// Alert Card
interface AlertCardProps {
  title: string;
  value: string;
  subValue?: string;
  icon: string;
  borderColor: string;
  iconBg: string;
}

const AlertCard: React.FC<AlertCardProps> = ({ title, value, subValue, icon, borderColor, iconBg }) => {
  return (
    <div className="border rounded-[6px] p-3 flex flex-col gap-2 border-[1.2px]" style={{ borderColor }}>
      <div className="flex items-center justify-between">
        <span className="text-[16px] text-[#322A2A] capitalize">{title}</span>
        <div className="w-7 h-7 rounded-[5px] flex items-center justify-center shrink-0" style={{ backgroundColor: iconBg }}>
          <span className="text-[12px]">{icon}</span>
        </div>
      </div>
      <div>
        <span className="text-[20px] font-bold text-[#1D2D39]">{value}</span>
        {subValue && <span className="text-[16px] font-semibold text-[#1D2D39] ml-1">{subValue}</span>}
      </div>
    </div>
  );
};

// Skeleton for lazy-loaded sections
const NurseSectionSkeleton = () => (
  <div className="animate-pulse">
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
      {/* Patient Management */}
      <div className="bg-white rounded-[12px] border border-[#E8EDF2] p-6">
        <div className="h-5 w-40 bg-[#E8EDF2] rounded mb-4" />
        <div className="h-10 bg-[#E8EDF2] rounded-[8px] mb-4" />
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-14 bg-[#E8EDF2] rounded" />
          ))}
        </div>
      </div>
      {/* Bills & Payments */}
      <div className="bg-white rounded-[12px] border border-[#E8EDF2] p-6">
        <div className="h-5 w-48 bg-[#E8EDF2] rounded mb-4" />
        <div className="space-y-3">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-12 bg-[#E8EDF2] rounded" />
          ))}
        </div>
      </div>
      {/* Alerts */}
      <div className="bg-white rounded-[12px] border border-[#E8EDF2] p-6">
        <div className="h-5 w-20 bg-[#E8EDF2] rounded mb-4" />
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-20 bg-[#E8EDF2] rounded-[6px]" />
          ))}
        </div>
      </div>
    </div>
  </div>
);

const NurseAnalytics = () => {
  const { userData, fetchUser }: { userData: any; fetchUser: any } = useAuth();
  const [selectedFilter, setSelectedFilter] = useState<string>(DateRangeKey.Today);
  const [dateRange, setDateRange] = useState<{
    start: string;
    end: string;
  } | null>(getDateRange(DateRangeKey.Today));
  const [shouldLoadLazySections, setShouldLoadLazySections] = useState(false);
  const loadMoreRef = useRef<HTMLDivElement>(null);

  const [page, setPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(5);
  const [searchTermAppointment, setSearchTermAppointment] = useState("");
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState("");
  
  // Debounce search term
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchTerm(searchTermAppointment);
    }, 500);

    return () => clearTimeout(timer);
  }, [searchTermAppointment]);
  const [filterRecalled, setFilterRecalled] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterDoctor, setFilterDoctor] = useState("");
  const [isSearchExpanded, setIsSearchExpanded] = useState(false);
  const [isAddAppointmentDrawerOpen, setIsAddAppointmentDrawerOpen] = useState(false);
  const appointmentSearchInputRef = useRef<HTMLInputElement>(null);
  const lastFullDataRef = useRef<any>(null);

  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [isWelcomeModalOpen, setIsWelcomeModalOpen] = useState(false);
  const [isSetupFlowOpen, setIsSetupFlowOpen] = useState(false);
  const [setupInitialStep, setSetupInitialStep] = useState(1);
  const [visitedSteps, setVisitedSteps] = useState<number[]>([]);
  const [isBannerVisible, setIsBannerVisible] = useState(true);
  const [finishLoading, setFinishLoading] = useState(false);

  const [syncFlags, setSyncFlags] = useState({
    syncTreatments: false,
    syncMedications: false,
    syncAdditionalFees: false,
    syncComplaints: false,
    syncPatientHistory: false,
    syncAdvices: false,
    syncExamination: false,
    syncDentalHistory: false,
    syncDiagnosis: false,
    syncAllergies: false,
  });

  const [notificationSettings, setNotificationSettings] = useState({
    appointmentConfirmation: false,
    invoiceNotification: false,
    prescriptionNotification: false,
    appointmentReminders: false,
    googleReviewCollection: false,
    consentFormNotification: false,
    dailyReportNotification: false,
  });

  const [logoFile, setLogoFile] = useState<any>(null);
  const [iconFile, setIconFile] = useState<any>(null);
  const [prescriptionTemplate, setPrescriptionTemplate] = useState("template1");

  // Clear search when date or doctor filters change
  useEffect(() => {
    setSearchTermAppointment("");
    setIsSearchExpanded(false);
  }, [dateRange, filterDoctor]);

  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [tab, setTab] = useState<string>("CASH");
  const [type, setType] = useState("FULL");
  const [bankType, setBankType] = useState("UPI");
  const [amount, setAmount] = useState<number>(0);
  const [transactionId, setTransactionId] = useState<string>("");
  const [payItem, setPayItem] = useState<any>({});

  const { updateMutation } = useCrud(`patient-invoice`, true, false);
  const { updateMutation: statusUpdate } = useCrud("appointment/status", true);
  const { updateMutation: updateBranchMutation } = useCrud("branches", true, false);
  const { updateMutation: updateNotifMutation } = useCrud("notifications/settings", true, false);
  const { updateMutation: updatePrintSettings } = useCrud("branches/common-settings", true, false);
  const { updateMutation: updateLogoMutation } = useCrud("clinic/logo", true, false);
  const { updateMutation: updateIconMutation } = useCrud("clinic/icon", true, false);
  const { updateMutation: updateClinicMutation } = useCrud("clinic", true, false);

  const handleClose = () => {
    setIsDrawerOpen(false);
    setTransactionId("");
    setAmount(0);
    setPayItem({});
  };

  const handleChangeAmount = (val: string) => {
    const value = Number(val);
    const dueAmount = payItem?.dueAmount || 0;
    if (value > dueAmount) {
      setAmount(dueAmount);
    } else {
      setAmount(value);
    }
  };

  const handlePaySubmit = (e: any) => {
    e.preventDefault();

    if (type === "PARTIAL") {
      if (amount <= 0) {
        showToast("error", "Amount required");
        return;
      }
      if (amount > (payItem?.dueAmount || 0)) {
        showToast("error", "Amount cannot exceed due amount");
        return;
      }
    }
    const dataObj = {
      type,
      amount: type === "FULL" ? (payItem?.dueAmount || 0) : amount,
      paymentType: tab,
      paymentMethod: tab === "BANK" ? bankType : "CASH",
      transactionId: transactionId,
      patientId: payItem?.patientId,
    };

    updateMutation.mutate(
      { id: `payment/${payItem?._id}`, updatedItem: dataObj },
      {
        onSuccess: async () => {
          showToast("success", "Payment added successfully!");
          await queryClient.invalidateQueries({ queryKey: ["analytics/nurse/overview"] });
          refetch();
          handleClose();
        },
        onError: (error: any) => {
          showToast("error", error?.response?.data?.message || "Failed to add payment");
        },
      },
    );
  };

  const handleFilterChange = (
    filter: string,
    customRange?: { start: string; end: string },
  ) => {
    setSelectedFilter(filter);
    if (filter === "custom" && customRange) {
      setDateRange(customRange);
    } else {
      setDateRange(getDateRange(filter as DateRangeKey));
    }
  };

  const getIds = () => {
    const primaryBranch = userData?.user?.isPrimary;
    const branch = (primaryBranch && typeof primaryBranch === "object") ? primaryBranch : userData?.branch?.[0];
    const branchId = branch?._id || (typeof primaryBranch === "string" ? primaryBranch : null);
    const clinicId = branch?.clinicId?._id || branch?.clinicId || userData?.user?.clinicId?._id;
    return { branchId, clinicId };
  };

  const onSaveStep1 = async () => {
    const { branchId, clinicId } = getIds();
    if (!branchId || !clinicId) return;
    await updateBranchMutation.mutateAsync({ id: branchId, updatedItem: syncFlags });
    await updateClinicMutation.mutateAsync({ id: clinicId, updatedItem: { isSynced: true } });
  };

  const onSaveStep2 = async () => {
    const { clinicId } = getIds();
    if (!clinicId) return;
    const notifData = {
      appointmentConfirmationNotification: notificationSettings.appointmentConfirmation,
      appointmentReminders: notificationSettings.appointmentReminders,
      invoiceNotification: notificationSettings.invoiceNotification,
      prescriptionNotification: notificationSettings.prescriptionNotification,
      googleReviewCollection: notificationSettings.googleReviewCollection,
      dailyReportNotification: notificationSettings.dailyReportNotification,
      consentFormNotification: notificationSettings.consentFormNotification,
    };
    await updateNotifMutation.mutateAsync({ id: clinicId, updatedItem: notifData });
    await updateClinicMutation.mutateAsync({ id: clinicId, updatedItem: { isNotificationComplete: true } });
  };

  const onSaveStep3 = async () => {
    const { clinicId } = getIds();
    if (!clinicId) return;
    if (logoFile) {
      const logofd = new FormData();
      logofd.append("file", logoFile);
      logofd.append("multipart", "true");
      await updateLogoMutation.mutateAsync({ id: clinicId, updatedItem: logofd });
    }
    if (iconFile) {
      const iconfd = new FormData();
      iconfd.append("file", iconFile);
      iconfd.append("multipart", "true");
      await updateIconMutation.mutateAsync({ id: clinicId, updatedItem: iconfd });
    }
  };

  const onSaveStep4 = async () => {
    const { branchId, clinicId } = getIds();
    if (!branchId || !clinicId) return;
    await updatePrintSettings.mutateAsync({ id: branchId, updatedItem: { template: prescriptionTemplate } });
    await updateClinicMutation.mutateAsync({ id: clinicId, updatedItem: { prescriptionTemplateId: prescriptionTemplate } });
  };

  const handleFinish = async () => {
    setFinishLoading(true);
    try {
      const { clinicId } = getIds();
      if (clinicId) {
        await finishClinicOnboarding(clinicId);
      }
      setIsBannerVisible(false);
      await fetchUser();
      setIsSetupFlowOpen(false);
      showToast("success", "Clinic set completed successfully");
    } catch (error: any) {
      showToast("error", error?.message || "Setup process failed");
    } finally {
      setFinishLoading(false);
    }
  };

  const handleStepClick = (stepId: number) => {
    setSetupInitialStep(stepId);
    setIsSetupFlowOpen(true);
  };

  const handleMarkVisited = async () => {
    try {
      await markUserVisited();
      await fetchUser();
    } catch (err) {
      console.error("Error marking as visited:", err);
    }
  };

  useEffect(() => {
    const clinic = userData?.user?.isPrimary?.clinicId;
    if (clinic?.isOnboardingComplete) {
      setIsBannerVisible(false);
    }
    if (clinic) {
      const completed = [];
      if (clinic.isSynced) completed.push(1);
      if (clinic.isNotificationComplete) completed.push(2);
      if (clinic.logo || clinic.icon) completed.push(3);
      if (clinic.prescriptionTemplateId) completed.push(4);
      setVisitedSteps(completed);
    }
  }, [userData]);

  useEffect(() => {
    if (!userData?.user?._id) return;
    const userIsMaster = userData?.user?.isMaster;
    const branchIsMaster = userData?.user?.isPrimary?.isMaster;
    const isNewClinic = userIsMaster !== true && branchIsMaster !== true;
    if (isNewClinic && userData?.user?.isFirstVisit === false) {
      const timer = setTimeout(() => setIsWelcomeModalOpen(true), 1500);
      return () => clearTimeout(timer);
    }
  }, [userData]);

  // Intersection Observer for lazy loading
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry.isIntersecting && !shouldLoadLazySections) {
          setShouldLoadLazySections(true);
        }
      },
      { rootMargin: "400px", threshold: 0.1 }
    );

    if (loadMoreRef.current) {
      observer.observe(loadMoreRef.current);
    }

    return () => observer.disconnect();
  }, [shouldLoadLazySections]);

  // Group G: stat cards
  const { data: nurseData, isLoading: nurseLoading, refetch } = useCrud(
    `analytics/nurse/overview`,
    !dateRange,
    false,
    false,
    dateRange ? {
      start: dateRange.start,
      end: dateRange.end,
      page,
      limit: rowsPerPage,
      search: debouncedSearchTerm || undefined,
      status: filterStatus || undefined,
      recalled: filterRecalled === "true" ? "true" : filterRecalled === "false" ? "false" : undefined,
      doctorId: filterDoctor || undefined,
    } : undefined
  );
  // Reset page when filters change
  useEffect(() => {
    setPage(1);
  }, [debouncedSearchTerm, filterRecalled, filterStatus, filterDoctor, dateRange, rowsPerPage]);

  // Cache full dashboard data when not searching
  useEffect(() => {
    if (nurseData && !debouncedSearchTerm) {
      lastFullDataRef.current = nurseData;
    }
  }, [nurseData, debouncedSearchTerm]);

  // Memoize display data to prevent infinite loops and blend search results
  const displayData = useMemo(() => {
    if (!nurseData) return lastFullDataRef.current;
    if (debouncedSearchTerm && lastFullDataRef.current) {
      return {
        ...(nurseData?.IsSearch ? null : lastFullDataRef.current),
        appointments: nurseData.appointments,
        appointmentsTotalCount: nurseData.appointmentsTotalCount,
      };
    }
    return nurseData;
  }, [nurseData, debouncedSearchTerm]);

  const s = displayData?.statCards || {};
  const appointments = displayData?.appointments || [];
  const recentPatients = displayData?.recentPatients || [];
  const recentBills = displayData?.recentBills || [];
  const alerts = displayData?.alerts || { lowStockCount: 0, outOfStockCount: 0 };

  const handleStatusUpdate = (appointmentId: string, newStatus: string) => {
    statusUpdate.mutate(
      { id: appointmentId, updatedItem: { status: newStatus, appId: appointmentId } },
      {
        onSuccess: () => {
          refetch();
        },
      }
    );
  };

  return (
    <div className="flex flex-col gap-5">
      {userData?.user?._id && isBannerVisible && (userData?.user?.isMaster !== true || userData?.user?.isPrimary?.isMaster !== true) && (
        <div className="animate-in fade-in slide-in-from-top-6 duration-700">
          <SetupBanner
            visitedSteps={visitedSteps}
            onContinueSetup={() => handleStepClick(1)}
            onStepClick={handleStepClick}
            onFinish={handleFinish}
            isSaving={finishLoading}
          />
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col xl:flex-row gap-4 xl:items-center xl:justify-between">
        <h4 className="font-raleway font-bold text-[20px] md:text-[24px] text-[#322A2A]">
          👋 Welcome, {userData?.user?.name || "Nurse"}
        </h4>
        <div className="flex items-center gap-3">
          <DateFilter selectedFilter={selectedFilter} onFilterChange={handleFilterChange} />
        </div>
      </div>
      <EmailVerificationBanner />
      <PlanExpiredBanner />

      {/* Top Stat Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard title="Appointments" value={nurseLoading ? "..." : String(s.appointments || 0)} iconBg="#FDE9D6" icon="/Kpi-Appointments-Icon.svg" />
        <StatCard title="Check-Ins" value={nurseLoading ? "..." : String(s.walkIns || 0)} iconBg="#F1F0FF" icon="/Kpi-CheckIn-Icon.svg" />
        <StatCard title="Pending Payments" value={nurseLoading ? "..." : String(s.pendingPayments || 0)} iconBg="#FADAFF" icon="/Kpi-Revenue-Icon.svg" />
        <StatCard title="No Shows" value={nurseLoading ? "..." : String(s.noShows || 0)} iconBg="#FDE9D6" icon="/Kpi-Transactions-Icon.svg" />
      </div>

      {/* Appointments Table */}
      <div className="bg-white rounded-[12px] border border-[#E8EDF2] p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-4">
          <h5 className="text-[20px] font-semibold text-[#322A2A] capitalize">Appointments</h5>
          <div className="flex items-center gap-3">
            {/* Clear Filter */}
            {(filterRecalled !== "" || filterStatus !== "" || filterDoctor !== "" || searchTermAppointment !== "") && (
              <button
                className="flex items-center gap-1.5 px-3 py-2 h-[44px] rounded-[8px] border border-[#FF5823] text-[#FF5823] text-[14px] font-medium bg-[#FFF3F0] hover:bg-[#ffe0d6] transition-colors cursor-pointer whitespace-nowrap"
                onClick={() => {
                  setFilterRecalled("");
                  setFilterStatus("");
                  setFilterDoctor("");
                  setSearchTermAppointment("");
                  setIsSearchExpanded(false);
                  setPage(1);
                }}
              >
                ✕ Clear Filter
              </button>
            )}

            <div
              className={`relative flex items-center h-[44px] rounded-[8px] transition-all duration-300 ease-in-out overflow-hidden border ${
                isSearchExpanded
                  ? "w-[250px] md:w-[350px] bg-white border-[#C8CDD9]"
                  : "w-[122px] bg-white border-[#C8CDD9] hover:bg-gray-50 cursor-pointer"
              }`}
              onClick={() => {
                if (!isSearchExpanded) {
                  setIsSearchExpanded(true);
                  setTimeout(() => appointmentSearchInputRef.current?.focus(), 100);
                }
              }}
            >
              <div className={`flex items-center gap-[14px] px-[14px] w-full ${isSearchExpanded ? "py-[12px]" : "py-[10px]"}`}>
                <FiSearch className="text-[22px] text-[#85969F] flex-shrink-0" />
                {isSearchExpanded ? (
                  <input
                    ref={appointmentSearchInputRef}
                    className="w-full font-medium text-[15px] text-[#375268] placeholder:text-[#85969F] leading-[17.5px] bg-transparent focus:outline-none"
                    placeholder="Search Patient (Name / Phone)"
                    type="text"
                    value={searchTermAppointment}
                    onBlur={(e) => {
                      if (!e.target.value) setIsSearchExpanded(false);
                    }}
                    onChange={(e) => setSearchTermAppointment(e.target.value)}
                  />
                ) : (
                  <span className="font-medium text-[16px] leading-[19px] text-[#85969F] whitespace-nowrap">Search</span>
                )}
              </div>
            </div>

            <AppointmentFilter
              initialFilters={{ recalled: filterRecalled, status: filterStatus, doctor: filterDoctor }}
              onApply={(filters: any) => {
                setFilterRecalled(filters.recalled || "");
                setFilterStatus(filters.status || "");
                setFilterDoctor(filters.doctor || "");
                setPage(1);
              }}
              onClear={() => {
                setFilterRecalled("");
                setFilterStatus("");
                setFilterDoctor("");
                setPage(1);
              }}
            />
            <Button
              className="Filter-apply-button flex items-center gap-2"
              onPress={() => setIsAddAppointmentDrawerOpen(true)}
            >
              <TbCirclePlus className="text-[22px] md:text-[24px]" />
              New Appointment
            </Button>
          </div>
        </div>
        <div className="overflow-x-auto w-full">
          <div className="min-w-[800px]">
            {/* Table Header */}
            <div className="flex items-center py-2 px-4 bg-[#F7F2F2] rounded-[7px] text-[14px] text-[#85969F] capitalize mb-2">
              <div className="w-[4%]">No</div>
              <div className="w-[10%]">Date</div>
              <div className="w-[18%]">Name</div>
              <div className="w-[12%]">Phone</div>
              <div className="w-[7%]">Token</div>
              <div className="w-[9%]">Gender/Age</div>
              <div className="w-[15%]">Doctor</div>
              <div className="w-[15%]">Status</div>
              <div className="w-[10%] flex justify-end pr-2">Action</div>
            </div>
            {/* Table Rows */}
            <div className="flex flex-col">
              {nurseLoading ? (
                <div className="py-10 flex justify-center items-center gap-2 text-[14px] text-[#85969F]">
                  <Spinner size="sm" />
                  <span>Loading appointments...</span>
                </div>
              ) : appointments.length > 0 ? (
                appointments.map((apt: any, idx: number) => (
                  <AppointmentRow key={apt.id || idx} index={idx + 1} {...apt} onStatusChange={handleStatusUpdate} />
                ))
              ) : (
                <div className="py-10 text-center text-[#85969F] text-[14px]">No recent appointments</div>
              )}
            </div>
          </div>
        </div>

        {/* Table Pagination */}
        {(displayData?.appointmentsTotalCount || 0) > 0 && (
          <div className="flex flex-col md:flex-row w-full items-center justify-between pt-5 border-t border-[#F7F2F2] mt-4 gap-4">
            <div className="flex items-center gap-2">
              <span className="text-sm text-[#85969F]">Rows per page:</span>
              <Dropdown placement="bottom-start">
                <DropdownTrigger>
                  <button className="h-[35px] px-2 bg-white border border-[#C8CDD9] rounded-[5px] flex items-center justify-center gap-1 text-[#375268] font-medium shadow-none text-[13px] hover:bg-gray-50 transition-all cursor-pointer">
                    {rowsPerPage}
                    <IoIosArrowDown className="text-[11px]" />
                  </button>
                </DropdownTrigger>
                <DropdownMenu
                  aria-label="Rows per page"
                  disallowEmptySelection
                  selectionMode="single"
                  selectedKeys={new Set([rowsPerPage.toString()])}
                  onSelectionChange={(keys: any) => {
                    const value = Number(Array.from(keys)[0]);
                    setRowsPerPage(value);
                  }}
                >
                  {ROWS_OPTIONS.map((opt) => (
                    <DropdownItem key={opt.toString()}>{opt}</DropdownItem>
                  ))}
                </DropdownMenu>
              </Dropdown>
            </div>
            <div className="flex items-center gap-5">
              <h4 className="text-sm text-[#375268]">Total Records : {displayData?.appointmentsTotalCount || 0}</h4>
              <Pagination
                isCompact
                showControls
                classNames={{
                  wrapper: "gap-[10px]",
                  item: "w-[35px] h-[35px] bg-white border border-[#C8CDD9] rounded-[5px] flex items-center justify-center text-[#375268] font-medium text-[14px]",
                  cursor: "w-[35px] h-[35px] bg-[#00D299] rounded-[5px] flex items-center justify-center text-white font-medium border-none shadow-none",
                  prev: "w-[35px] h-[35px] bg-white border border-[#C8CDD9] rounded-[5px] flex items-center justify-center text-[#375268] font-medium text-[14px]",
                  next: "w-[35px] h-[35px] bg-white border border-[#C8CDD9] rounded-[5px] flex items-center justify-center text-[#375268] font-medium text-[14px]",
                }}
                color="primary"
                page={page}
                total={Math.ceil((displayData?.appointmentsTotalCount || 0) / rowsPerPage) || 1}
                onChange={setPage}
              />
            </div>
          </div>
        )}
      </div>

      {/* Lazy load trigger point */}
      <div 
        ref={loadMoreRef} 
        className={`${shouldLoadLazySections ? "hidden" : "h-10 flex items-center justify-center"}`}
      >
        {!shouldLoadLazySections && (
          <div className="flex items-center gap-3 text-[13px] text-[#85969F]">
            <div className="animate-pulse">Scroll to load more analytics</div>
          </div>
        )}
      </div>

      {/* Bottom Row - Lazy loaded */}
      {shouldLoadLazySections ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Patient Management */}
          <div className="bg-white rounded-[12px] border border-[#E8EDF2] p-6">
            <div className="flex items-center justify-between mb-4">
              <h5 className="text-[20px] font-semibold text-[#322A2A]">Recent Patients</h5>
              <Link href="/patients" className="text-[14px] text-[#00D299] font-semibold underline">
                View All
              </Link>
            </div>
            {/* Recent Patients */}
            <div>
              <div className="flex flex-col">
                {recentPatients.length > 0 ? (
                  recentPatients.map((patient: any, idx: number) => (
                    <RecentPatient 
                      key={idx} 
                      name={patient.patientName || patient.name || "Unknown"} 
                      gender={patient.gender} 
                      age={patient.age} 
                      treatment={patient.treatment || "General Checkup"} 
                      patientId={patient._id || patient.id}
                    />
                  ))
                ) : (
                  <div className="py-2 text-[#85969F] text-[14px]">No recent patients</div>
                )}
              </div>
            </div>
          </div>

          {/* Bills & Payments */}
          <div className="bg-white rounded-[12px] border border-[#E8EDF2] p-6">
            <div className="flex items-center justify-between mb-4">
              <h5 className="text-[20px] font-semibold text-[#322A2A] capitalize">Bills & payments</h5>
              <Link href="/invoices" className="text-[14px] text-[#00D299] font-semibold underline">
                View all
              </Link>
            </div>
            {/* Bill Items */}
            <div className="flex flex-col">
              {recentBills.length > 0 ? (
                recentBills.map((bill: any, idx: number) => (
                  <BillPayment 
                    key={idx} 
                    _id={bill._id} 
                    patientName={bill.patientName} 
                    patientPhone={bill.patientPhone} 
                    amount={bill.amount} 
                    dueAmount={bill.dueAmount} 
                    onCollect={() => {
                      // Preselect amount if partial
                      setAmount(bill.dueAmount);
                      setPayItem(bill);
                      setIsDrawerOpen(true);
                    }}
                  />
                ))
              ) : (
                <div className="py-2 text-[#85969F] text-[14px]">No pending bills</div>
              )}
            </div>
          </div>

          {/* Alerts */}
          <div className="bg-white rounded-[12px] border border-[#E8EDF2] p-6">
            <h5 className="text-[20px] font-semibold text-[#322A2A] mb-4">Alerts</h5>
            <div className="flex flex-col gap-3">
              <AlertCard
                title="Out of Stock Items"
                value={String(alerts.outOfStockCount)}
                subValue="Items"
                icon="🚨"
                borderColor="#FDA4AF"
                iconBg="#ff6b7dff"
              />
              <AlertCard
                title="Low Stock Items"
                value={String(alerts.lowStockCount)}
                subValue="Items"
                icon="⚠️"
                borderColor="#FDE68A"
                iconBg="#f3da78ff"
              />
            </div>
          </div>
        </div>
      ) : (
        <NurseSectionSkeleton />
      )}

      {/* Payment Drawer */}
      <DrawerForm
        footerActions={
          <>
            {updateMutation.isPending ? (
              <Button isLoading className="Form-create-button" color="primary" form="myForm" type="button">
                loading...
              </Button>
            ) : (
              <Button
                className="Form-create-button"
                color="primary"
                form="myForm"
                isDisabled={type === "PARTIAL" && (amount <= 0 || amount > (payItem?.dueAmount || 0))}
                type="submit"
              >
                Confirm Payment
              </Button>
            )}
          </>
        }
        isClose={true}
        isOpen={isDrawerOpen}
        size="xl"
        title="Collect Payment"
        onClose={handleClose}
      >
        <form className="flex flex-col gap-[34px]" id="myForm" onSubmit={handlePaySubmit}>
          <div className="p-2 md:p-3 border-[1px] border-B5 flex flex-col gap-5 rounded-[14px]">
            <h5 className="Collect-payment-sub-heading">Choose payment amount</h5>
            <div className="grid grid-cols-2 gap-3 sm:gap-[34px]">
              <div
                className={`w-full p-2 md:p-3 rounded-[8px] h-full ${type === "FULL" ? "border-[1px] border-B1" : "Collect-payment-box-design"}`}
                onClick={() => setType("FULL")}
              >
                <div className="flex gap-2.5 items-start">
                  <div className={`w-4 h-4 mt-[2px] rounded-[50%] flex items-center justify-center ${type === "FULL" ? "bg-B1 transform transition-all duration-300" : "border-[1px] border-B2"}`}>
                    <div className="h-2 w-2 bg-white rounded-[50%]" />
                  </div>
                  <div className="flex flex-col gap-2">
                    <p className="Collect-payment-text-heading">Full payment</p>
                    <p className="Collect-payment-box-text">₹{Math.round(payItem?.dueAmount || 0)}</p>
                  </div>
                </div>
              </div>
              <div
                className={`w-full p-2 md:p-3 rounded-[8px] ${type === "PARTIAL" ? "border-[1px] border-B1" : "Collect-payment-box-design"}`}
                onClick={() => setType("PARTIAL")}
              >
                <div className="flex flex-col gap-2.5">
                  <div className="flex gap-2.5 items-center">
                    <div className={`w-4 h-4 rounded-[50%] flex items-center justify-center ${type === "PARTIAL" ? "bg-B1 transform transition-all duration-300" : "border-[1px] border-B2"}`}>
                      <div className="h-2 w-2 bg-white rounded-[50%]" />
                    </div>
                    <p className="Collect-payment-text-heading">Partial payment</p>
                  </div>
                  <div className="flex flex-col gap-1.5">
                    <label className="font-normal text-[12px] md:text-[14px] leading-[14.44px] md:leading-[16.44px] text-[#322A2A]">Enter Amount</label>
                    <input
                      required
                      className="Input-field Input-text cursor-pointer border border-[#E2E8F0] px-3 py-2 rounded-md"
                      min={0}
                      placeholder="Enter amount"
                      type="number"
                      value={"" + amount}
                      onChange={(e: any) => handleChangeAmount(e.target.value)}
                    />
                  </div>
                  {type === "PARTIAL" && (
                    <p className="font-normal text-[12px] md:text-[14px] leading-[14.8px] md:leading-[16.8px] text-B2">
                      Balance:{" "}
                      <span className="font-semibold text-[14px] md:text-[16px] leading-[16.8px] md:leading-[18.8px] text-black">
                        ₹{Math.max(0, Math.round((payItem?.dueAmount || 0) - amount))}
                      </span>
                    </p>
                  )}
                </div>
              </div>
            </div>
          </div>
          <div className="p-2 md:p-3 border-[1px] border-B5 flex flex-col gap-5 rounded-[14px]">
            <h5 className="Collect-payment-sub-heading text-[#322A2A] font-semibold">Payment method</h5>
            <div className="grid grid-cols-2 gap-3 sm:gap-[34px]">
              <div
                className={`w-full p-2.5 md:p-4 rounded-[8px] cursor-pointer ${tab === "CASH" ? "border-[1px] border-B1" : "Collect-payment-box-design border border-[#E2E8F0]"}`}
                onClick={() => setTab("CASH")}
              >
                <p className="flex gap-2.5 items-center font-medium text-[14px] md:text-[16px] leading-[18.8px] md:leading-[20.8px] text-black">
                  <Image alt="Cash" height={24} src="/CollectPayment-Cash-Image.svg" width={24} /> Cash
                </p>
              </div>
              <div
                className={`w-full p-2.5 md:p-4 rounded-[8px] cursor-pointer ${tab === "BANK" ? "border-[1px] border-B1" : "Collect-payment-box-design border border-[#E2E8F0]"}`}
                onClick={() => setTab("BANK")}
              >
                <p className="flex gap-2.5 items-center font-medium text-[14px] md:text-[16px] leading-[18.8px] md:leading-[20.8px] text-black">
                  <BsBank className="text-[18px]" /> Bank
                </p>
              </div>
            </div>
            <div>
              {tab === "BANK" && (
                <>
                  <div className="flex flex-col gap-5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-[34px] w-full">
                      <div
                        className={`p-2.5 md:p-3 flex gap-2 items-center cursor-pointer rounded-[8px] ${bankType === "UPI" ? "border-[1px] border-B1" : "Collect-payment-box-design border border-[#E2E8F0]"}`}
                        onClick={() => setBankType("UPI")}
                      >
                        <div className={`w-4 h-4 mt-[2px] rounded-[50%] flex items-center justify-center ${bankType === "UPI" ? "bg-B1 transform transition-all duration-300" : "border-[1px] border-B2"}`}>
                          <div className="h-2 w-2 bg-white rounded-[50%]" />
                        </div>
                        <p className="Collect-payment-box-text">UPI</p>
                        <Image alt="UPI" height={22} src="/CollectPayment-UPI-Image.svg" width={57} />
                      </div>
                      <div
                        className={`p-2.5 md:p-3 flex gap-2 items-center cursor-pointer rounded-[8px] ${bankType === "CARD" ? "border-[1px] border-B1" : "Collect-payment-box-design border border-[#E2E8F0]"}`}
                        onClick={() => setBankType("CARD")}
                      >
                        <div className={`w-4 h-4 mt-[2px] rounded-[50%] flex items-center justify-center ${bankType === "CARD" ? "bg-B1 transform transition-all duration-300" : "border-[1px] border-B2"}`}>
                          <div className="h-2 w-2 bg-white rounded-[50%]" />
                        </div>
                        <p className="Collect-payment-box-text">Card</p>
                        <CiCreditCard1 className="text-[24px]" />
                      </div>
                    </div>
                    <div>
                      <input
                        className="Input-field Input-text border border-[#E2E8F0] px-3 py-2 rounded-md w-full"
                        placeholder="Enter transaction id"
                        type="text"
                        value={transactionId}
                        onChange={(e: any) => setTransactionId(e.target.value)}
                      />
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </form>
      </DrawerForm>
      <AddAppointmentDrawer
        initialDoctorId={filterDoctor}
        isOpen={isAddAppointmentDrawerOpen}
        onClose={() => setIsAddAppointmentDrawerOpen(false)}
        onSuccess={() => refetch()}
      />

      <WelcomeModal
        isOpen={isWelcomeModalOpen}
        onClose={() => {
          setIsWelcomeModalOpen(false);
          handleMarkVisited();
        }}
        onStartSetup={() => {
          setIsWelcomeModalOpen(false);
          setIsSetupFlowOpen(true);
          setSetupInitialStep(1);
          handleMarkVisited();
        }}
        userData={userData}
      />

      <SetupFlowModal
        isOpen={isSetupFlowOpen}
        onClose={() => setIsSetupFlowOpen(false)}
        userData={userData}
        visitedSteps={visitedSteps}
        setVisitedSteps={setVisitedSteps}
        initialStep={setupInitialStep}
        syncFlags={syncFlags}
        setSyncFlags={setSyncFlags}
        notificationSettings={notificationSettings}
        setNotificationSettings={setNotificationSettings}
        logoFile={logoFile}
        setLogoFile={setLogoFile}
        iconFile={iconFile}
        setIconFile={setIconFile}
        prescriptionTemplate={prescriptionTemplate}
        setPrescriptionTemplate={setPrescriptionTemplate}
        onSaveStep1={onSaveStep1}
        onSaveStep2={onSaveStep2}
        onSaveStep3={onSaveStep3}
        onSaveStep4={onSaveStep4}
        handleFinish={handleFinish}
        finishLoading={finishLoading}
      />
    </div>
  );
};

export default NurseAnalytics;
