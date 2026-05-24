"use client";

import React, { useState, useEffect, useRef, useMemo } from "react";
import dynamic from "next/dynamic";import { ApexOptions } from "apexcharts";
import Link from "next/link";
import Image from "next/image";
import { FiInfo } from "react-icons/fi";
import { AiOutlineEye, AiOutlineEyeInvisible } from "react-icons/ai";
import { HiArrowsRightLeft } from "react-icons/hi2"
import { IoTrendingUp, IoTrendingDown } from "react-icons/io5";
import {
  Pagination,
  Modal,
  ModalContent,
  ModalFooter,
  useDisclosure,
  Spinner,
  Button,
  Dropdown,
  DropdownTrigger,
  DropdownMenu,
  DropdownItem,
  Select,
  SelectItem,
  Tooltip,
} from "@heroui/react";
import {
  IoAlertCircle,
  IoCheckmarkCircle,
  IoCloseCircle,
} from "react-icons/io5";
import { IoIosArrowDown } from "react-icons/io";
import { FiSearch } from "react-icons/fi";
import { useRouter } from "next/navigation";
import { IoEllipsisVertical } from "react-icons/io5";
import TreatmentCard from "./TreatmentCard";
import CreateTreatment from "../dashboard/CreateTreatment";
import { consentService } from "@/APIs/services/consentService";
import useToast from "@/components/Common/Toast/Toast";
import { formatTeethDisplay } from "@/app/utils/teethUtils";
import AppointmentFilter from "@/app/(dashboard)/appointments/AppointmentFilter";
import AddAppointmentDrawer from "./AddAppointmentDrawer";
import { TbCirclePlus } from "react-icons/tb";

import { useCrud } from "@/APIs/ReactQuery";
import API from "@/APIs/API";
import { useAuth } from "@/app/context/AuthContext";
import { formatDoctorName } from "@/app/utils/formateDoctorName";
import DateFilter from "@/components/Common/DateFilter/DateFilter";
import {
  DateRangeKey,
  getDateRange,
} from "@/components/Common/DateAndTime/ConvertTimeAmPm";
import { formatDate } from "@/app/utils/dateFormat";
import PatientDueTooltip from "@/components/Common/PatientDueTooltip";
import DrAnalyticsSkeleton, { TreatmentModalSkeleton } from "@/components/Common/AnalyticsSkeleton";
import WelcomeModal from "@/components/Common/WelcomeModal";
import SetupFlowModal from "@/components/Common/SetupFlowModal";
import SetupBanner from "@/components/Common/SetupBanner";
import PlanExpiredBanner from "@/components/PlanExpiredBanner";
import EmailVerificationBanner from "@/components/Common/EmailVerificationBanner";
import {
  markUserVisited,
  finishClinicOnboarding,
} from "@/APIs/EndPoint";

const Chart = dynamic(() => import("react-apexcharts"), { ssr: false });

// Types
interface StatCardProps {
  title: string;
  value: string;
  iconBg: string;
  icon: string;
  trend?: number;
}

const ROWS_OPTIONS = [10, 20, 50, 100];

// Stat Card Component
const StatCard: React.FC<StatCardProps> = ({ title, value, iconBg, icon, trend }) => {
  const hasTrend = trend !== undefined && trend !== null;
  const isPositive = (trend ?? 0) >= 0;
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
      <div className="relative z-10 flex items-end justify-between">
        <span className="text-[24px] font-semibold text-[#1D2D39]">{value}</span>
        {hasTrend && (
          <span className={`flex items-center gap-0.5 text-[12px] font-medium px-2 py-0.5 rounded-full ${
            isPositive ? "text-[#5C9837] bg-[#EAFFF6]" : "text-[#E11D48] bg-[#FFF1F2]"
          }`}>
            {isPositive ? <IoTrendingUp className="text-[10px]" /> : <IoTrendingDown className="text-[10px]" />}
            {Math.abs(trend!)}%
          </span>
        )}
      </div>
    </div>
  );
};

// Appointment Row
interface AppointmentRowProps {
  index: number;
  name: string;
  pid: string;
  phone: string;
  token: string | number;
  date: string;
  time: string;
  age: string;
  gender: string;
  status: "Pending" | "Checked In" | "In process" | "Completed" | "Cancelled";
  id: string;
  onStatusChange: (appointmentId: string, newStatus: string) => void;
  isNew?: boolean;
  showInfo?: boolean;
  avatarColor?: string;
  patientId: string;
  doctorColor?: string;
  doctorName?: string;
  recalled?: boolean;
  notes?: string;
  patientComplaint?: any[];
  due?: number;
  onStartProcedure: (item: any) => void;
}

const AppointmentRow: React.FC<AppointmentRowProps> = ({
  index,
  name,
  pid,
  phone,
  token,
  date,
  time,
  age,
  gender,
  status,
  id: appointmentId,
  onStatusChange,
  isNew,
  showInfo,
  patientId,
  doctorColor,
  doctorName,
  recalled,
  notes,
  patientComplaint,
  due,
  onStartProcedure,
}) => {
  const normalizedStatus =
    status === "Checked In"
      ? "Check In"
      : status === "In process"
        ? "In process"
        : status;

  const getDropdownStatusStyles = (status: string) => {
    switch (status) {
      case "Pending":
        return {
          outer: "bg-white border-[#F7F2F2]",
          inner: "border-[1px] border-[#C8CDD9] bg-[#F7F2F2] text-[#1D2D39]",
        };
      case "Check In":
        return {
          outer: "bg-white border-[#F7F2F2]",
          inner: "border-[1px] border-[#009AFF] bg-[#E4F4FF] text-[#1D2D39]",
        };
      case "In process":
      case "In Process":
        return {
          outer: "bg-white border-[#F7F2F2]",
          inner: "border-[1px] border-[#FFCC00] bg-[#FFFAE5] text-[#1D2D39]",
        };
      case "Completed":
        return {
          outer: "bg-white border-[#F7F2F2]",
          inner: "border-[1px] border-[#00D299] bg-[#E1FFF7] text-[#1D2D39]",
        };
      case "Cancelled":
        return {
          outer: "bg-white border-[#F7F2F2]",
          inner: "border-[1px] border-[#FF5823] bg-[#FFE8E0] text-[#1D2D39]",
        };
      default:
        return {
          outer: "bg-white border-[#F7F2F2]",
          inner: "border-[1px] border-[#C8CDD9] bg-[#F7F2F2] text-[#1D2D39]",
        };
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "Pending":
        return <IoAlertCircle className="text-lg text-orange-500" />;
      case "Cancelled":
        return <IoCloseCircle className="text-lg text-red-500" />;
      case "Completed":
        return <IoCheckmarkCircle className="text-lg text-green-500" />;
      default:
        return null;
    }
  };

  const dropdownStyles = getDropdownStatusStyles(normalizedStatus);

  return (
    <div className="flex items-center py-2 px-4 border-b border-[#F7F2F2] last:border-0 hover:bg-[#F8FAFC] rounded-[5px] transition-colors">
      <div className="w-[4%] text-[14px] text-[#1D2D39] font-normal">{index}</div>
      <div className="w-[10%] flex flex-col justify-center">
        <span className="text-[14px] text-[#1D2D39] font-medium leading-tight">{date}</span>
        <span className="text-[12px] text-[#85969F]">{time}</span>
      </div>
      <div className="w-[20%] flex gap-2">
        <div className="w-3.5 h-3.5 rounded-[3px] mt-[3px] shrink-0" style={{ backgroundColor: doctorColor }} />
        <div className="flex flex-col overflow-hidden">
          <div className="flex items-center gap-2">
            <Link href={`/patients/${patientId}`}>
            <span className="text-[14px] text-[#1D2D39] font-medium capitalize transition-colors duration-200 hover:text-[#00D299] whitespace-nowrap">{name.length > 15 ? `${name.slice(0, 15)}...` : name}</span>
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
            {showInfo && (
              <div className="text-[#85969F] flex-shrink-0">
                <FiInfo size={16} />
              </div>
            )}
          </div>
          <span className="text-[12px] text-[#85969F] truncate">ID: {pid || "-"}</span>
        </div>
      </div>
      <div className="w-[10%] text-[14px] text-[#1D2D39] font-medium">{phone}</div>
      <div className="w-[7%] text-[14px] text-[#1D2D39] font-medium">{token}</div>
      <div className="w-[9%] text-[14px] text-[#1D2D39] font-medium uppercase">
        {gender ? gender.charAt(0) : "-"}/{age || "-"}
      </div>
      <div className="w-[16%] flex items-center gap-1.5 overflow-hidden">
        <div className="w-2.5 h-2.5 rounded-[3px] shrink-0" />
        <span className="text-[13px] font-medium text-[#1D2D39] truncate">{doctorName || "-"}</span>
      </div>
      <div className="w-[14%]">
        <Dropdown>
          <DropdownTrigger>
            <button
              className={`inline-flex items-center justify-center rounded-[7px] border-[1px] opacity-100 cursor-pointer hover:opacity-80 transition-opacity ${dropdownStyles.outer}`}
              style={{
                width: "120px",
                height: "36px",
                padding: "6px 4px",
                gap: "8px",
              }}
            >
              <span
                className={`inline-flex items-center justify-center rounded-[22px] border-[1px] opacity-100 font-Montserrat font-medium capitalize ${dropdownStyles.inner}`}
                style={{
                  width: "100%",
                  height: "24px",
                  padding: "2px 4px",
                  gap: "3px",
                  fontSize: "13px",
                  lineHeight: "100%",
                  letterSpacing: "0%",
                }}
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
            <DropdownItem
              key="Pending"
              endContent={<IoAlertCircle className="text-lg text-orange-500" />}
              isDisabled={normalizedStatus === "Pending"}
            >
              Pending
            </DropdownItem>
            <DropdownItem
              key="Check In"
              isDisabled={normalizedStatus === "Check In"}
            >
              Check In
            </DropdownItem>
            <DropdownItem
              key="In process"
              isDisabled={normalizedStatus === "In process"}
            >
              In process
            </DropdownItem>
            <DropdownItem
              key="Cancelled"
              endContent={<IoCloseCircle className="text-lg text-red-500" />}
              isDisabled={normalizedStatus === "Cancelled"}
            >
              Cancelled
            </DropdownItem>
            <DropdownItem
              key="Completed"
              endContent={<IoCheckmarkCircle className="text-lg text-green-500" />}
              isDisabled={normalizedStatus === "Completed"}
            >
              Completed
            </DropdownItem>
          </DropdownMenu>
        </Dropdown>
      </div>
      <div className="w-[10%] flex justify-center">
        <button
          className={`w-full py-1.5 rounded-[8px] text-[13px] font-medium transition-all
            ${
              status === "Pending" || status === "Cancelled"
                ? "bg-[#00D299] text-white cursor-not-allowed opacity-60"
                : "bg-[#00D299] text-white hover:bg-[#00C08A] cursor-pointer shadow-sm"
            }`}
          disabled={status === "Pending" || status === "Cancelled"}
          onClick={() => onStartProcedure({
            _id: appointmentId,
            patientId: { _id: patientId },
            token,
            patientComplaint
          })}
        >
          Start
        </button>
      </div>
    </div>
  );
};

// Ongoing Treatment Row
interface TreatmentRowProps {
  index: number;
  treatmentId: string;
  patientId: string;
  patientName: string;
  treatmentName: string;
  currentStage: string;
}

const TreatmentRow: React.FC<TreatmentRowProps> = ({
  index,
  treatmentId,
  patientId,
  patientName,
  treatmentName,
  currentStage,
}) => {
  return (
    <div className="flex items-center py-3 px-2 hover:bg-[#F8FAFC] rounded-[5px]">
      <div className="w-[4%] text-[14px] text-[#1D2D39] font-normal">{index}</div>
      <div className="w-[28%] text-[14px] text-[#1D2D39] font-medium truncate capitalize">{patientName}</div>
      <div className="w-[33%] text-[14px] text-[#1D2D39] truncate">{treatmentName}</div>
      <div className="w-[20%] text-[14px] text-[#1D2D39] truncate">{currentStage}</div>
      <div className="w-[15%] flex justify-end">
        <Link href={`/dashboard/${treatmentId}`}>
          <button className="px-3 py-2 border border-[#C8CDD9] rounded-[8px] text-[14px] text-[#1D2D39] hover:bg-[#F8FAFC] transition-colors cursor-pointer">
            View Case
          </button>
        </Link>
      </div>
    </div>
  );
};

// Follow-up Item
interface FollowUpItemProps {
  name: string;
  treatment: string;
  status: "overdue" | "dueToday" | "dueTomorrow";
  statusText: string;
}

const FollowUpItem: React.FC<FollowUpItemProps> = ({ name, treatment, status, statusText }) => {
  const statusStyles = {
    overdue: "bg-[#FFF1F2] text-[#E11D48]",
    dueToday: "bg-[#FFFBEB] text-[#F59E0B]",
    dueTomorrow: "bg-[#EFF6FF] text-[#3B82F6]",
  };

  const iconStyles = {
    overdue: "🚨",
    dueToday: "📆",
    dueTomorrow: "⚠️",
  };

  return (
    <div className="flex items-center gap-3 py-3 border-b border-[#E2E8F0] last:border-0 hover:bg-[#F8FAFC] rounded-[5px] transition-colors">
      <div className="w-9 h-9 bg-[#009AFF] rounded-[5px] flex items-center justify-center">
        <Image alt="Patient Profile" height={22} src="/Patient-Profile-Image.svg" width={22} />
      </div>
      <div className="flex-1">
        <p className="text-[16px] font-semibold text-[#322A2A]">{name}</p>
        <p className="text-[14px] text-[#64748B]">{treatment}</p>
      </div>
      <div className={`flex items-center gap-1.5 px-2 py-1 rounded-[6px] ${statusStyles[status]}`}>
        <span className="text-[12px]">{iconStyles[status]}</span>
        <span className="text-[12px] font-normal capitalize">{statusText}</span>
      </div>
    </div>
  );
};

// Patient Summary Card
interface PatientSummaryCardProps {
  label: string;
  value: string;
}

const PatientSummaryCard: React.FC<PatientSummaryCardProps> = ({ label, value }) => {
  return (
    <div className="flex-1 bg-[#F8FAFC] rounded-[12px] p-3 flex flex-col gap-2 justify-between hover:shadow-lg transform transition-all duration-300">
      <div className="flex items-center gap-2">
        <div className="w-7 h-[26px] bg-[#CBD5E1] rounded-[3px] flex items-center justify-center">
          <Image alt="icon" height={14} src="/Kpi-Appointments-Icon.svg" width={14} />
        </div>
        <span className="text-[14px] text-[#1D2D39] capitalize">{label}</span>
      </div>
      <p className="text-[20px] font-semibold text-[#1D2D39]">{value}</p>
    </div>
  );
};

// Mini Stat Card with trend
interface MiniStatCardProps {
  label: string;
  value: string;
  trend?: string;
  onToggleReveal?: () => void;
  isRevealed?: boolean;
}

const MiniStatCard: React.FC<MiniStatCardProps> = ({ label, value, trend, onToggleReveal, isRevealed }) => {
  const isNegative = trend ? trend.startsWith('-') : false;
  return (
    <div className="flex-1 bg-[#F8FAFC] rounded-[12px] p-3 flex flex-col gap-2 justify-between hover:shadow-lg transform transition-all duration-300">
      <div className="flex items-center justify-between">
        <span className="text-[14px] text-[#1D2D39] capitalize">{label}</span>
        <div className="w-7 h-[26px] bg-[#CBD5E1] rounded-[3px] flex items-center justify-center">
          <Image alt="icon" height={14} src="/Kpi-Revenue-Icon.svg" width={14} />
        </div>
      </div>
      <div className="flex items-center gap-2">
        <span className="text-[20px] font-semibold text-[#1D2D39]">{value}</span>
        {onToggleReveal && (
          <button onClick={onToggleReveal} className="text-[#94A3B8] hover:text-[#64748B] flex-shrink-0 transition-colors">
            {isRevealed ? <AiOutlineEyeInvisible size={16} /> : <AiOutlineEye size={16} />}
          </button>
        )}
        {trend && (
          <div className="flex items-center gap-1">
            <div className={`w-4 h-4 rounded-[2px] flex items-center justify-center ${isNegative ? "bg-[#FFF1F2]" : "bg-[#CDFEE8]"}`}>
              {isNegative ? <IoTrendingDown className="text-[#E11D48] text-[10px]" /> : <IoTrendingUp className="text-[#5C9837] text-[10px]" />}
            </div>
            <span className={`text-[14px] font-semibold ${isNegative ? "text-[#E11D48]" : "text-[#5C9837]"}`}>{trend}</span>
          </div>
        )}
      </div>
    </div>
  );
};

// Revenue Trend Chart
const RevenueTrendChart: React.FC<{ data?: number[]; labels?: string[]; loading?: boolean }> = ({ data, labels, loading }) => {
  const hasData = data && data.length > 0;
  const chartData = hasData ? data : [];
  const chartLabels = labels && labels.length ? labels.map(l => l.replace(/^W(\d+)$/, 'Week $1')) : [];
  const maxVal = hasData ? Math.max(...chartData) : 100;
  const yMax = Math.ceil(maxVal * 1.2 / 10) * 10 || 100;

  const chartOptions: ApexOptions = {
    chart: {
      type: "area",
      height: 200,
      toolbar: { show: false },
      fontFamily: "Inter, sans-serif",
      animations: {
        enabled: true,
        dynamicAnimation: {
          enabled: false
        }
      }
    },
    colors: ["#00D299"],
    fill: {
      type: "gradient",
      gradient: {
        shadeIntensity: 1,
        opacityFrom: 0.4,
        opacityTo: 0.05,
        stops: [0, 100],
      },
    },
    dataLabels: { enabled: false },
    stroke: {
      curve: "monotoneCubic",
      width: 3,
      colors: ["#00D299"],
    },
    xaxis: {
      categories: chartLabels,
      labels: {
        style: { colors: "#8D9092", fontSize: "12px" },
      },
      axisBorder: { show: false },
      axisTicks: { show: false },
    },
    yaxis: {
      labels: {
        style: { colors: "#8D9092", fontSize: "12px" },
        formatter: (value) => {
          if (value >= 1000) return `₹${(value / 1000).toFixed(1)}K`;
          return `₹${value}`;
        },
      },
      min: 0,
      max: yMax,
      tickAmount: 4,
    },
    grid: {
      borderColor: "#F1F5F9",
      strokeDashArray: 0,
      padding: { top: 0, right: 0, bottom: 0, left: 0 },
    },
    markers: {
      size: 0,
      colors: ["#00D299"],
      strokeColors: "#fff",
      strokeWidth: 2,
      hover: { size: 6 },
    },
    tooltip: {
      custom: function ({ dataPointIndex, w }: { dataPointIndex: number; w: any }) {
        const value = w.globals.series[0][dataPointIndex];
        return `
          <div class="bg-white p-3 rounded-lg shadow-lg border border-gray-100">
            <p class="text-xs text-gray-500 mb-1">${chartLabels[dataPointIndex]}</p>
            <p class="text-sm font-semibold text-gray-800">₹${value >= 1000 ? (value / 1000).toFixed(1) + 'K' : value}</p>
          </div>
        `;
      },
    },
  };

  const series = [
    { name: "Revenues", data: chartData },
  ];

  if (loading) {
    return <div className="w-full h-[200px] flex items-center justify-center text-[13px] text-[#85969F]">Loading...</div>;
  }

  if (!hasData) {
    return <div className="w-full h-[200px] flex items-center justify-center text-[13px] text-[#85969F]">No earning data available.</div>;
  }

  return (
    <div className="w-full">
      <Chart height={200} options={chartOptions} series={series} type="area" />
    </div>
  );
};

// Treatment Type Bar
interface TreatmentTypeBarProps {
  label: string;
  percentage: string;
  width: string;
  gradientColors: string;
}

const TreatmentTypeBar: React.FC<TreatmentTypeBarProps> = ({
  label,
  percentage,
  width,
  gradientColors,
}) => {
  return (
    <div className="flex items-center gap-4">
      <span className="text-[14px] text-[#1D2D39] w-[190px] truncate">{label}</span>
      <div className="flex-1 flex items-center gap-4">
        <div className="flex-1 h-4 bg-[#F1F5F9] rounded-[16px] overflow-hidden">
          <div
            className="h-full rounded-[22px] hover:brightness-110 transition-all duration-400"
            style={{
              width,
              background: gradientColors,
            }}
          />
        </div>
        <span className="text-[14px] text-[#1D2D39] font-medium w-[40px]">{percentage}</span>
      </div>
    </div>
  );
};


const DrAnalytics = () => {
  const { userData, fetchUser }: { userData: any; fetchUser: any } = useAuth();
  const isAdmin = userData?.user?.admin === "ADMIN";
  const [revenueVisible, setRevenueVisible] = useState(false);
  const [teamDrId, setTeamDrId] = useState(userData?.team?.userId || null);

  const [selectedFilter, setSelectedFilter] = useState<string>(DateRangeKey.Today);
  const [dateRange, setDateRange] = useState<{
    start: string;
    end: string;
  } | null>(getDateRange(DateRangeKey.Today));

  const [page, setPage] = useState(1);
  const [rowsPerPage, setRowsPerPage] = useState(10);
  const [searchTermAppointment, setSearchTermAppointment] = useState("");
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState("");

  // Onboarding state (same as Dashboard.tsx)
  const [isWelcomeModalOpen, setIsWelcomeModalOpen] = useState(false);
  const [isSetupFlowOpen, setIsSetupFlowOpen] = useState(false);
  const [setupInitialStep, setSetupInitialStep] = useState(1);
  const [visitedSteps, setVisitedSteps] = useState<number[]>([]);
  const [isBannerVisible, setIsBannerVisible] = useState(true);
  const { showToast } = useToast();

  // Debounce search term
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchTerm(searchTermAppointment);
    }, 500);

    return () => clearTimeout(timer);
  }, [searchTermAppointment]);

  // Sync banner visibility with backend state (same as Dashboard.tsx)
  useEffect(() => {
    const clinic = userData?.user?.isPrimary?.clinicId;
    if (clinic?.isOnboardingComplete) {
      setIsBannerVisible(false);
    }

    if (clinic) {
      const completed = [];
      // Step 1: Clinical Data Sync
      if (clinic.isSynced) completed.push(1);

      // Step 2: Notification Settings
      if (clinic.isNotificationComplete) completed.push(2);

      // Step 3: Clinic Branding
      if (clinic.logo || clinic.icon) completed.push(3);

      // Step 4: Prescription Design
      if (clinic.prescriptionTemplateId) completed.push(4);

      setVisitedSteps(completed);
    }
  }, [userData]);

  // Show Welcome Modal if user hasn't seen it yet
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

  const handleMarkVisited = async () => {
    try {
      await markUserVisited();
      await fetchUser();
    } catch (err) {
      console.error("Error marking as visited:", err);
    }
  };

  const handleStepClick = (stepId: number) => {
    setSetupInitialStep(stepId);
    setIsSetupFlowOpen(true);
  };

  const [finishLoading, setFinishLoading] = useState(false);

  const handleFinish = async () => {
    setFinishLoading(true);
    try {
      const { branchId, clinicId } = getIds();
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

  const [filterRecalled, setFilterRecalled] = useState("");
  const [filterStatus, setFilterStatus] = useState("");
  const [filterDoctor, setFilterDoctor] = useState("");
  const [activeTab, setActiveTab] = useState("All");
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isSearchExpanded, setIsSearchExpanded] = useState(false);
  const appointmentSearchInputRef = useRef<HTMLInputElement>(null);
  const hasLoadedOnce = useRef(false);
  const lastFullDataRef = useRef<{ data: any; key: string } | null>(null);

  // SetupFlowModal state (same as Dashboard.tsx)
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

  const branchId = userData?.user?.isPrimary?._id;
  const router = useRouter();

  // Clear search when date or doctor filters change
  useEffect(() => {
    setSearchTermAppointment("");
    setIsSearchExpanded(false);
  }, [dateRange, filterDoctor, teamDrId]);
  const { isOpen, onOpen, onOpenChange, onClose } = useDisclosure();
  const [patientId, setPatientId] = useState<string | null>(null);
  const [appointmentId, setAppointmentId] = useState<string | null>(null);
  const [token, setToken] = useState(0);
  const [patientComplaint, setPatientComplaint] = useState([]);
  const [selectedTreatmentId, setSelectedTreatmentId] = useState<string | null>(null);
  const [expandedCases, setExpandedCases] = useState<Set<string>>(new Set());
  const [isStarting, setIsStarting] = useState(false);
  const [fetchedTreatments, setFetchedTreatments] = useState<any[]>([]);
  const [consentStatuses, setConsentStatuses] = useState<Record<string, any>>({});

  const {
    data: treatmentData,
    isLoading: treatmentDataLoading,
    refetch: refetchTreatments,
  } = useCrud(`treatment/patient/${patientId}`, !!patientId);

  const { createMutation, isLoading: treatmentCreating } = useCrud("treatment", true, false);
  const { updateMutation } = useCrud("treatment", true, false);

  const handleClose = () => {
    setPatientId(null);
    setAppointmentId(null);
    setToken(0);
    setPatientComplaint([]);
    setSelectedTreatmentId(null);
    setExpandedCases(new Set());
    setIsStarting(false);
    setFetchedTreatments([]);
    onClose();
  };

  const handleCreateTreatment = async (
    pId?: string,
    appId?: string,
    complaint?: any[],
    tkn?: number,
  ) => {
    const finalPatientId = pId || patientId;
    const finalAppointmentId = appId || appointmentId;
    const finalPatientComplaint = complaint || patientComplaint;
    const finalToken = tkn || token;

    const dataObj = {
      patientId: finalPatientId,
      branchId,
      createdBy: userData?.user?._id,
      appointmentIds: [finalAppointmentId],
      patientComplaintsId: finalPatientComplaint,
    };

    createMutation.mutate(dataObj, {
      onSuccess: (data: any) => {
        router.push(`/dashboard/${data?._id}/?appId=${finalAppointmentId}&token=${finalToken}`);
        handleClose();
        showToast("success", "Starting a new Case Sheet");
      },
    });
  };

  const startProcedure = async (item: any) => {
    const currentPatientId = item?.patientId?._id;
    const currentAppointmentId = item?._id;
    const currentToken = item?.token;
    const currentPatientComplaint = item?.patientComplaint;

    setPatientComplaint(currentPatientComplaint);
    setPatientId(currentPatientId);
    setAppointmentId(currentAppointmentId);
    setToken(currentToken);

    // 1. Open modal immediately and set instant loading state for skeleton
    setIsStarting(true);
    onOpen();

    // 2. Fetch data (Direct API call to bypass stale hook state)
    const response = await API.get(`treatment/patient/${currentPatientId}`);
    const data = response?.data || [];

    // 3. Decide path
    if (data.length === 0) {
      // 0 cases: Auto-create and redirect. Skeleton stays visible.
      handleCreateTreatment(
        currentPatientId,
        currentAppointmentId,
        currentPatientComplaint,
        currentToken,
      );
    } else {
      // 1+ cases: Store locally and reveal modal
      setFetchedTreatments(data);
      setIsStarting(false);
    }
  };

  const fetchConsentStatus = async (planId: string) => {
    if (consentStatuses[planId]) return;
    try {
      const template = await consentService.getConsentByTreatmentPlanId(planId);
      const signed = await consentService.getSignedConsentByTreatmentPlanId(planId).catch(() => null);
      setConsentStatuses((prev: any) => ({
        ...prev,
        [planId]: { required: !!template, signed: !!signed, loaded: true },
      }));
    } catch (err) {
      setConsentStatuses((prev: any) => ({
        ...prev,
        [planId]: { required: false, signed: false, loaded: true },
      }));
    }
  };

  const handleSignConsentModal = async (planId: string) => {
    try {
      const res = await consentService.generateTreatmentSignLink(planId);
      if (res.url) window.open(res.url, "_blank");
      else showToast("error", "Failed to generate consent link");
    } catch (err: any) {
      showToast("error", err?.response?.data?.message || "Failed to initialize consent link");
    }
  };

  const handleViewSignedConsent = async (planId: string) => {
    showToast("info", "View Signed Consent functionality is coming to Analytics soon.");
  };

  const toggleExpandCase = (treatmentId: string) => {
    setExpandedCases((prev) => {
      const newSet = new Set(prev);
      if (newSet.has(treatmentId)) newSet.delete(treatmentId);
      else newSet.add(treatmentId);
      return newSet;
    });
  };

  const handleContinueWithTreatment = async () => {
    if (!selectedTreatmentId) return;

    const selectedTreatment = fetchedTreatments?.find(
      (t: any) => t._id === selectedTreatmentId,
    );

    if (!selectedTreatment) return;

    const dataObj = {
      appointmentIds: Array.isArray(selectedTreatment?.appointmentIds)
        ? selectedTreatment?.appointmentIds.includes(appointmentId)
          ? selectedTreatment.appointmentIds
          : Array.from(
            new Set([...selectedTreatment.appointmentIds, appointmentId]),
          )
        : [appointmentId],
      appId: appointmentId,
    };

    updateMutation.mutate(
      { id: selectedTreatmentId, updatedItem: dataObj },
      {
        onSuccess: () => {
          router.push(
            `/dashboard/${selectedTreatmentId}/?appId=${appointmentId}&token=${token}`,
          );
          handleClose();
        },
      },
    );
  };

  // Reset page when filters change
  useEffect(() => {
    setPage(1);
  }, [debouncedSearchTerm, filterRecalled, filterStatus, filterDoctor, activeTab, dateRange, teamDrId, rowsPerPage]);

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

  const { data: team } = useCrud("team/doctor", !isAdmin);

  const handleDrchange = (drId: any) => {
    setTeamDrId(drId);
  };

  const currentKey = `${dateRange?.start}-${dateRange?.end}-${filterDoctor || teamDrId}`;

  // Group E: stat cards + patient summary
  const { data: overviewData, isLoading: overviewLoading, refetch } = useCrud(
    'analytics/doctor/overview',
    !dateRange,
    false,
    false,
    dateRange ? { 
      start: dateRange.start, 
      end: dateRange.end,
      doctorId: filterDoctor || teamDrId || undefined,
      page,
      limit: rowsPerPage,
      search: debouncedSearchTerm || undefined,
      status: filterStatus || (activeTab === 'Check-in' ? ["Check In", "In process", "Completed"] : activeTab !== 'All' ? activeTab : undefined),
      recalled: filterRecalled === "true" ? "true" : filterRecalled === "false" ? "false" : undefined
    } : undefined,
  );

  // Cache full dashboard data when not searching and on All tab
  useEffect(() => {
    // ONLY cache as "Full" data if there are no filters active at all
    const isFullData = !debouncedSearchTerm && activeTab === "All" && !filterStatus && !filterRecalled;
    
    if (overviewData && isFullData) {
      lastFullDataRef.current = { data: overviewData, key: currentKey };
    }
  }, [overviewData, debouncedSearchTerm, activeTab, filterStatus, filterRecalled, currentKey]);

  // Memoize display data to prevent infinite loops and blend search results
  const displayData = useMemo(() => {
    // Only use cached data if the key (date/doctor) matches current context
    const cached = lastFullDataRef.current?.key === currentKey ? lastFullDataRef.current.data : null;

    if (!overviewData) return cached;
    
    // Blending logic: if we have search or tab filter, use stats from cached full data
    const isFiltered = debouncedSearchTerm || activeTab !== "All" || filterStatus || filterRecalled;
    
    if (isFiltered && cached) {
      return {
        ...cached, // Use stable stats/counts from full dashboard data
        appointments: overviewData.appointments, // Use filtered list from current response
        appointmentsTotalCount: overviewData.appointmentsTotalCount,
      };
    }
    
    return overviewData;
  }, [overviewData, debouncedSearchTerm, activeTab, filterStatus, filterRecalled, currentKey]);

  const { updateMutation: statusUpdate } = useCrud("appointment/status", true);
  const { updateMutation: updateBranchMutation } = useCrud("branches", true, false);
  const { updateMutation: updateNotifMutation } = useCrud("notifications/settings", true, false);
  const { updateMutation: updatePrintSettings } = useCrud("branches/common-settings", true, false);
  const { updateMutation: updateLogoMutation } = useCrud("clinic/logo", true, false);
  const { updateMutation: updateIconMutation } = useCrud("clinic/icon", true, false);
  const { updateMutation: updateClinicMutation } = useCrud("clinic", true, false);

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

  const handleStatusUpdate = (appointmentId: string, newStatus: string) => {
    const dataObj = {
      status: newStatus,
      appId: appointmentId,
    };

    statusUpdate.mutate(
      { id: appointmentId, updatedItem: dataObj },
      {
        onSuccess: () => {
          refetch();
        },
      }
    );
  };

  // Group F: charts
  const { data: chartsData, isLoading: chartsLoading } = useCrud(
    'analytics/doctor/charts',
    false,
    false,
    false,
    dateRange ? { 
      year: new Date(dateRange.start).getFullYear(), 
      start: dateRange.start, 
      end: dateRange.end,
      doctorId: filterDoctor || teamDrId || undefined
    } : { 
      year: new Date().getFullYear(),
      doctorId: filterDoctor || teamDrId || undefined
    },
  );

  const s = displayData?.statCards || {};
  const t = displayData?.trendCards || {};
  const summary = displayData?.summary || {};
  const patients = displayData?.patientSummary || {};
  const doctorColor = displayData?.doctorColor || userData?.team?.colour;
  const fmt = (n: number) => `₹${(n || 0).toLocaleString('en-IN')}`;

  // Show full skeleton ONLY on first load (not on search/filter refetches)
  if (!hasLoadedOnce.current && overviewLoading) return <DrAnalyticsSkeleton />;
  if (!overviewLoading) hasLoadedOnce.current = true;

  return (
    <div>
      <div className="flex flex-col gap-6 md:gap-8 lg:gap-[30px]">
        {/* SetupBanner - same condition as Dashboard.tsx */}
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
            👋 Welcome, {userData?.user?.name}
          </h4>
          <div className="flex flex-col md:flex-row md:items-center gap-4">
            {isAdmin && (
              <Select
                className="w-[220px]"
                classNames={{
                  trigger: "bg-[#A5F8E9] text-[#375268] h-[45.5px] rounded-[8px] border-none shadow-none",
                  value: "text-[#375268] font-medium",
                  selectorIcon: "text-[#375268]",
                }}
                placeholder="Select Doctor"
                selectedKeys={teamDrId ? new Set([teamDrId]) : new Set(["__all__"])}
                selectorIcon={<HiArrowsRightLeft className="text-[#375268] text-[18px]" />}
                onSelectionChange={(value: any) => {
                  const id = Array.from(value)[0] as string;
                  handleDrchange(id === "__all__" ? null : id);
                }}
              >
                <SelectItem key="__all__" className="text-[#375268] font-medium">
                  All Doctors
                </SelectItem>
                {(Array.isArray(team) ? team : team?.data || []).map((doctor: any) => (
                  <SelectItem
                    key={doctor?.userId}
                    className="text-[#375268]"
                  >
                    {formatDoctorName(doctor?.name)}
                  </SelectItem>
                ))}
              </Select>
            )}
            <DateFilter selectedFilter={selectedFilter} onFilterChange={handleFilterChange} />
          </div>
        </div>
        <EmailVerificationBanner />
        <PlanExpiredBanner />

      {/* Top Stat Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard title="Appointments" value={String(s.appointments || 0)} iconBg="#FDE9D6" icon="/Kpi-Appointments-Icon.svg" trend={t.appointments} />
        <StatCard title="Ongoing treatments" value={String(s.ongoingTreatments || 0)} iconBg="#F1F0FF" icon="/Kpi-CheckIn-Icon.svg" />
        <StatCard title="Follow ups" value={String(s.followUps || 0)} iconBg="#FADAFF" icon="/Kpi-Revenue-Icon.svg" trend={t.followUps} />
        <StatCard title="Missed Appointments" value={String(s.missedAppointments || 0)} iconBg="#FDE9D6" icon="/Kpi-Transactions-Icon.svg" trend={t.missedAppointments} />
      </div>

      {/* Appointments Table */}
      <div className="bg-white rounded-[12px] border border-[#E8EDF2] p-6">
        <div className="flex flex-wrap items-center justify-between mb-6 gap-4">
          <div className="flex items-center gap-6">
            <h5 className="text-[20px] font-semibold text-[#322A2A] capitalize">Appointments</h5>
            <div className="w-fit p-[7px] flex flex-wrap gap-1 md:gap-3 items-center bg-[#F3F4F6] border border-[#DCDFE3] rounded-[6px]">
              <button
                className={`py-1.5 px-3 font-medium text-[18px] leading-[20px] text-center cursor-pointer transform transition-all duration-300 rounded-[6px] ${
                  activeTab === "All" ? "text-white bg-[#00D299]" : "text-[#375268] hover:bg-white"
                }`}
                onClick={() => setActiveTab("All")}
              >
                All{" "}
                <span className={activeTab === "All" ? "text-[#FFFFFF]" : "text-[#00D299]"}>
                  ({displayData?.statusCounts?.all || 0})
                </span>
              </button>
              <button
                className={`py-1.5 px-3 font-medium text-[18px] leading-[20px] text-center cursor-pointer transform transition-all duration-300 rounded-[6px] ${
                  activeTab === "Check-in" ? "text-white bg-[#00D299]" : "text-[#375268] hover:bg-white"
                }`}
                onClick={() => setActiveTab("Check-in")}
              >
                Check-in
              </button>
              <button
                className={`py-1.5 px-3 font-medium text-[18px] leading-[20px] text-center cursor-pointer transform transition-all duration-300 rounded-[6px] ${
                  activeTab === "Completed" ? "text-white bg-[#00D299]" : "text-[#375268] hover:bg-white"
                }`}
                onClick={() => setActiveTab("Completed")}
              >
                Completed
              </button>
            </div>
          </div>

          <div className="flex gap-3 items-center">
            {/* Clear Filter — shown when any filter is active */}
            {(filterRecalled !== "" || filterStatus !== "" || filterDoctor !== "" || searchTermAppointment !== "") && (
              <button
                className="flex items-center gap-1.5 px-3 py-2 h-[44px] rounded-[8px] border border-[#FF5823] text-[#FF5823] text-[14px] font-medium bg-[#FFF3F0] hover:bg-[#ffe0d6] transition-colors cursor-pointer whitespace-nowrap flex-shrink-0"
                onClick={() => {
                  setFilterRecalled("");
                  setFilterStatus("");
                  setFilterDoctor("");
                  setSearchTermAppointment("");
                  setIsSearchExpanded(false);
                  setActiveTab("All");
                  setPage(1);
                }}
              >
                ✕ Clear Filter
              </button>
            )}
            <div
              className={`relative flex items-center h-[44px] rounded-[8px] transition-all duration-300 ease-in-out overflow-hidden border ${
                isSearchExpanded
                  ? "w-[250px] md:w-[410px] bg-white border-[#C8CDD9]"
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
                    placeholder="Search Appointment (Patient name / phone)"
                    type="text"
                    value={searchTermAppointment}
                    onBlur={(e) => {
                      if (!e.target.value) {
                        setIsSearchExpanded(false);
                      }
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
                setActiveTab("All");
                setPage(1);
              }}
              onClear={() => {
                setFilterRecalled("");
                setFilterStatus("");
                setFilterDoctor("");
                setActiveTab("All");
                setPage(1);
              }}
            />
            <Button
              className={`bg-[#00D299] text-white font-medium text-[16px] rounded-[8px] h-[44px] flex items-center transition-all duration-300 ease-in-out overflow-hidden ${
                isSearchExpanded ? "w-[44px] min-w-0 p-0 justify-center gap-0" : "w-[210px] px-[12px] gap-2"
              }`}
              onPress={() => setIsDrawerOpen(true)}
            >
              <TbCirclePlus className="text-[22px] md:text-[24px] flex-shrink-0" />
              <span className={`transition-all duration-300 ease-in-out overflow-hidden whitespace-nowrap ${
                isSearchExpanded ? "max-w-0 opacity-0" : "max-w-[170px] opacity-100"
              }`}>
                New Appointment
              </span>
            </Button>
          </div>
        </div>
        {/* Table Header */}
        <div className="flex items-center py-2 px-4 bg-[#F7F2F2] rounded-[7px] text-[14px] text-[#85969F] capitalize mb-2">
          <div className="w-[4%]">No</div>
          <div className="w-[10%]">Date</div>
          <div className="w-[20%]">Name</div>
          <div className="w-[10%]">Phone</div>
          <div className="w-[7%]">Token</div>
          <div className="w-[9%]">Gender/Age</div>
          <div className="w-[16%]">Doctor</div>
          <div className="w-[14%]">Status</div>
          <div className="w-[10%] text-center">Action</div>
        </div>
        {/* Table Rows */}
        <div className="flex flex-col">
          {overviewLoading ? (
            <div className="py-10 flex justify-center items-center gap-2 text-[14px] text-[#85969F]">
              <Spinner size="sm" />
              <span>Loading appointments...</span>
            </div>
          ) : displayData?.appointments && displayData.appointments.length > 0 ? (
            displayData.appointments.map((apt: any, idx: number) => (
              <AppointmentRow
                key={apt.id}
                id={apt.id}
                index={idx + 1}
                name={apt.name}
                pid={apt.pid}
                phone={apt.phone}
                token={apt.token}
                date={apt.date}
                time={apt.time}
                age={apt.age}
                gender={apt.gender}
                status={apt.status}
                onStatusChange={handleStatusUpdate}
                isNew={apt.isNew}
                avatarColor={apt.avatarColor}
                patientId={apt.patientId}
                doctorColor={apt.doctorColor || doctorColor}
                doctorName={apt.doctorName}
                recalled={apt.recalled}
                notes={apt.notes}
                patientComplaint={apt.patientComplaint}
                due={apt.due}
                onStartProcedure={startProcedure}
              />
            ))
          ) : (
            <div className="py-10 text-center text-[#85969F] text-[14px]">
              No appointments available! <br />
              Create a new appointment to get started.
            </div>
          )}
        </div>

        {/* Table Pagination */}
        {(displayData?.appointmentsTotalCount || 0) > 0 && (
          <div className="flex w-full items-center justify-between pt-5 border-t border-[#F7F2F2] mt-4">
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
                  cursor:
                    "w-[35px] h-[35px] bg-[#00D299] rounded-[5px] flex items-center justify-center text-white font-medium border-none shadow-none",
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

      {/* Patients & Appointments Stats */}
      <div className="bg-white rounded-[12px] border border-[#E8EDF2] p-6">
        <div className="flex items-center justify-between mb-4">
          <h5 className="text-[20px] font-semibold text-[#322A2A] capitalize">Patients & Appointments</h5>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          <MiniStatCard label="Total Cases Handled" value={String(summary.totalCasesHandled || 0)} trend="" />
          <MiniStatCard label="Total Revenue" value={revenueVisible ? fmt(summary.earningsEarned) : "••••"} trend={t.earningsEarned !== undefined ? `${t.earningsEarned >= 0 ? '+' : ''}${t.earningsEarned}%` : ""} onToggleReveal={() => setRevenueVisible(v => !v)} isRevealed={revenueVisible} />
          <MiniStatCard label="Active Patients" value={String(patients.activePatients || 0)} trend="" />
          <MiniStatCard label="Commission Earned" value={fmt(summary.commissionEarned)} trend={t.commissionEarned !== undefined ? `${t.commissionEarned >= 0 ? '+' : ''}${t.commissionEarned}%` : ""} />
        </div>
      </div>

      {/* Main Content Grid */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5">
        {/* Left Column - Treatments and Charts */}
        <div className="xl:col-span-8 flex flex-col gap-5">
          {/* Ongoing Treatments */}
          <div className="bg-white rounded-[12px] border border-[#E8EDF2] p-6">
            <h5 className="text-[20px] font-semibold text-[#322A2A] mb-4">Ongoing Treatments</h5>
            <div className="flex items-center py-2 px-2 bg-[#F7F2F2] rounded-[7px] text-[14px] text-[#85969F] capitalize mb-2">
              <div className="w-[4%]">No</div>
              <div className="w-[28%]">Patient Name</div>
              <div className="w-[33%]">Treatment Name</div>
              <div className="w-[20%]">Current Stage</div>
              <div className="w-[15%] text-end px-3">Actions</div>
            </div>
            {/* Table Rows */}
            <div className="flex flex-col">
              {overviewData?.ongoingTreatmentsList && overviewData.ongoingTreatmentsList.length > 0 ? (
                overviewData.ongoingTreatmentsList.map((apt: any, idx: number) => (
                  <TreatmentRow
                    key={apt.id}
                    index={idx + 1}
                    treatmentId={apt.id}
                    patientId={apt.patientId}
                    patientName={apt.patientName}
                    treatmentName={apt.treatmentName}
                    currentStage={apt.currentStage}
                  />
                ))
              ) : (
                <div className="py-10 text-center text-[#85969F] text-[14px]">
                  No ongoing treatments found.
                </div>
              )}
            </div>
          </div>

          {/* Revenue Trend Chart - full width */}
          <div className="bg-white rounded-[12px] border border-[#E8EDF2] p-6">
            <h5 className="text-[20px] font-semibold text-[#322A2A] mb-4">Revenue Trend</h5>
            <RevenueTrendChart
              data={chartsData?.earningTrend?.data}
              labels={chartsData?.earningTrend?.labels}
              loading={chartsLoading}
            />
          </div>
        </div>

        {/* Right Column - Follow-ups, Cases by Treatment Type, Patient Summary */}
        <div className="xl:col-span-4 flex flex-col gap-5">
          {/* Follow-ups & Recalls */}
          <div className="bg-white rounded-[12px] border border-[#E8EDF2] p-6">
            <div className="flex items-center justify-between mb-4">
              <h5 className="text-[20px] font-semibold text-[#322A2A]">Follow-ups & Recalls</h5>
              <Link href="/appointments?tab=recall" className="text-[14px] text-[#00D299] font-semibold underline">
                View All
              </Link>
            </div>
            <div className="flex flex-col">
              {overviewData?.followUpsList && overviewData.followUpsList.length > 0 ? (
                overviewData.followUpsList.map((f: any) => (
                  <FollowUpItem
                    key={f.id}
                    name={f.name}
                    treatment={f.treatment}
                    status={f.status}
                    statusText={f.statusText}
                  />
                ))
              ) : (
                <div className="py-6 text-center text-[#85969F] text-[14px]">
                  No upcoming follow-ups.
                </div>
              )}
            </div>
          </div>

          {/* Cases by Treatment Type */}
          <div className="bg-white rounded-[12px] border border-[#E8EDF2] p-6">
            <div className="flex items-center justify-between mb-4">
              <h5 className="text-[20px] font-semibold text-[#322A2A]">Cases by treatment type</h5>
            </div>
            <div className="flex flex-col gap-4">
              {chartsLoading ? (
                <p className="text-[13px] text-[#85969F] py-4 text-center">Loading...</p>
              ) : (chartsData?.casesByTreatmentType || []).length > 0 ? (
                (chartsData.casesByTreatmentType as any[]).map((t: any, i: number) => {
                  const gradients = [
                    "linear-gradient(90deg, #00D299 0%, #006C4F 100%)"
                  ];
                  return (
                    <TreatmentTypeBar
                      key={t.label}
                      gradientColors={gradients[i % gradients.length]}
                      label={t.label}
                      percentage={`${t.percentage}%`}
                      width={`${t.percentage}%`}
                    />
                  );
                })
              ) : (
                <p className="text-[13px] text-[#85969F] py-4 text-center">No case data available.</p>
              )}
            </div>
          </div>

          {/* Patients Summary */}
          <div className="bg-white rounded-[12px] border border-[#E8EDF2] p-4">
            <div className="flex items-center justify-between mb-4">
              <h5 className="text-[20px] font-semibold text-[#322A2A]">Patients Summary</h5>
            </div>
            <div className="flex flex-col gap-3">
              <div className="flex gap-3">
                <PatientSummaryCard label="Active Patients" value={String(patients.activePatients || 0)} />
                <PatientSummaryCard label="New Patients" value={String(patients.newPatients || 0)} />
              </div>
            </div>
          </div>
        </div>
      </div>

      <Modal
        classNames={{
          base: "bg-white max-h-[84vh] max-w-[90vw] overflow-hidden",
          backdrop: "bg-black/50",
          wrapper: "p-0",
        }}
        hideCloseButton={true}
        isDismissable={false}
        isOpen={isOpen}
        scrollBehavior="inside"
        size="5xl"
        onOpenChange={handleClose}
      >
        <ModalContent className="overflow-hidden">
          {(onClose) => (
            <>
              {isStarting || treatmentDataLoading || treatmentCreating ? (
                <div className="p-6 flex flex-col h-full overflow-hidden">
                  <TreatmentModalSkeleton />
                </div>
              ) : (
                <>
                  <div className="p-6 flex flex-col h-full overflow-hidden">
                    {fetchedTreatments?.length === 0 ? (
                      <div className="flex flex-col gap-6">
                        <div className="flex flex-col gap-2">
                          <h2 className="font-semibold text-[20px] leading-[100%] text-[#322A2A]">
                            Start Treatment
                          </h2>
                          <p className="font-[Montserrat] font-normal text-[14px] leading-[100%] text-[#85969F]">
                            Continue with existing treatment plans or start new plan
                          </p>
                        </div>

                        <div className="flex justify-center items-center min-h-[300px]">
                          <CreateTreatment
                            appoinmentId={appointmentId}
                            handleClose={handleClose}
                            patientComplaint={patientComplaint}
                            patientId={patientId}
                            token={token}
                            treatmentData={treatmentData}
                          />
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col gap-5 h-full overflow-hidden">
                        <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4 flex-shrink-0">
                          <div className="flex flex-col gap-2">
                            <h2 className="font-semibold text-[20px] leading-[100%] text-[#322A2A]">
                              Start Treatment
                            </h2>
                            <p className="font-[Montserrat] font-normal text-[14px] leading-[100%] text-[#85969F]">
                              Continue with existing case sheet or start new one
                            </p>
                          </div>
                          <CreateTreatment
                            appoinmentId={appointmentId}
                            handleClose={handleClose}
                            patientComplaint={patientComplaint}
                            patientId={patientId}
                            token={token}
                            treatmentData={treatmentData}
                          />
                        </div>

                        <div className="flex flex-col gap-3 flex-1 overflow-hidden">
                          <div className="flex-shrink-0">
                            <h3 className="font-semibold text-[16px] leading-[100%] text-[#322A2A]">
                              Existing Case Sheets ({fetchedTreatments?.length || 0})
                            </h3>
                          </div>

                          <div className="w-full flex flex-col gap-5 flex-1 overflow-y-auto pr-2 custom-scrollbar">
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                              {[...fetchedTreatments]
                                .sort(
                                  (a: any, b: any) =>
                                    new Date(b.updatedAt).getTime() -
                                    new Date(a.updatedAt).getTime(),
                                )
                                .map((treatment: any) => {
                                  const isExpanded = expandedCases.has(treatment._id);
                                  const plans = treatment.planIds || [];
                                  const displayPlans = isExpanded ? plans : plans.slice(0, 2);

                                  return (
                                    <div key={treatment._id} className="flex flex-col gap-3 h-full">
                                      <TreatmentCard
                                        appointmentId={appointmentId}
                                        isSelected={selectedTreatmentId === treatment._id}
                                        item={treatment}
                                        token={token}
                                        onSelect={() => setSelectedTreatmentId(treatment._id)}
                                      >
                                        {plans.length === 0 ? (
                                          <div className="flex-1 h-full flex items-center justify-center p-8 bg-[#F7F2F2] rounded-[8px] min-h-[120px]">
                                            <p className="font-[Montserrat] font-normal text-[16px] text-[#85969F] italic">
                                              No Treatment Plans Yet
                                            </p>
                                          </div>
                                        ) : (
                                          <div className="flex flex-col gap-3">
                                            {displayPlans.map((plan: any, index: number) => (
                                              <div
                                                key={plan._id || index}
                                                className="flex flex-col gap-3 p-[16px] border border-[#C8CDD9] rounded-[8px] bg-white"
                                              >
                                                <div className="flex flex-col gap-6">
                                                  {/* First Row - Teeth, Last updated */}
                                                  <div className="grid grid-cols-[auto_auto] gap-x-6 items-center">
                                                    <div className="flex items-center justify-start gap-2">
                                                      <p className="font-[Montserrat] font-regular text-[14px] leading-[100%] text-[#85969F]">
                                                        Teeth
                                                      </p>
                                                      <p className="font-[Montserrat] font-regular text-[14px] leading-[100%] text-[#1D2D39]">
                                                        {plan.selectType === "isMulti"
                                                          ? formatTeethDisplay(plan?.teethArray) || "--"
                                                          : plan?.teeth?.name || "--"}
                                                      </p>
                                                      <Dropdown
                                                        placement="bottom-end"
                                                        onOpenChange={(open) => {
                                                          if (open) fetchConsentStatus(plan._id);
                                                        }}
                                                      >
                                                        <DropdownTrigger>
                                                          <Button
                                                            isIconOnly
                                                            size="sm"
                                                            variant="light"
                                                            className="text-[#85969F] h-6 w-6 min-w-0"
                                                          >
                                                            <IoEllipsisVertical className="text-[16px]" />
                                                          </Button>
                                                        </DropdownTrigger>
                                                        <DropdownMenu aria-label="Consent Actions">
                                                          {(() => {
                                                            const status = consentStatuses[plan._id];
                                                            const items = [];
                                                            items.push(
                                                              <DropdownItem
                                                                key="send"
                                                                onPress={() => showToast("info", "Coming Soon")}
                                                              >
                                                                Send Consent
                                                              </DropdownItem>
                                                            );
                                                            if (status?.loaded) {
                                                              if (status.required && !status.signed) {
                                                                items.push(
                                                                  <DropdownItem
                                                                    key="sign"
                                                                    onPress={() => handleSignConsentModal(plan._id)}
                                                                  >
                                                                    View and Sign Consent
                                                                  </DropdownItem>
                                                                );
                                                              }
                                                              if (status.signed) {
                                                                items.push(
                                                                  <DropdownItem
                                                                    key="view-signed"
                                                                    onPress={() => handleViewSignedConsent(plan._id)}
                                                                  >
                                                                    View Signed Consent
                                                                  </DropdownItem>
                                                                );
                                                              }
                                                            }
                                                            return items;
                                                          })()}
                                                        </DropdownMenu>
                                                      </Dropdown>
                                                    </div>
                                                    <div className="flex items-center justify-end gap-2">
                                                      <p className="font-[Montserrat] font-normal text-[14px] leading-[100%] text-[#85969F]">
                                                        Last updated
                                                      </p>
                                                      <p className="font-[Montserrat] font-regular text-[14px] leading-[100%] text-[#1D2D39] max-w-[150px] truncate">
                                                        {formatDate(plan?.updatedAt)}
                                                      </p>
                                                    </div>
                                                  </div>

                                                  {/* Second Row - Treatment, Status */}
                                                  <div className="grid grid-cols-[auto_auto] gap-x-6 items-center">
                                                    <div className="flex items-center gap-2">
                                                      <p className="font-[Montserrat] font-normal text-[14px] leading-[100%] text-[#85969F]">
                                                        Treatment
                                                      </p>
                                                      <Tooltip content={plan?.procedure?.name || "--"}>
                                                        <p className="font-[Montserrat] font-regular text-[14px] leading-[100%] text-[#1D2D39] max-w-[150px] truncate">
                                                          {plan?.procedure?.name || "--"}
                                                        </p>
                                                      </Tooltip>
                                                    </div>
                                                    <div className="flex items-center justify-end gap-2">
                                                      <p className="font-[Montserrat] font-normal text-[14px] leading-[100%] text-[#85969F]">
                                                        Status
                                                      </p>
                                                      <p
                                                        className={`w-full flex items-center justify-center whitespace-nowrap font-[Montserrat] font-regular text-[14px] leading-[100%] text-[#1D2D39] px-[8px] py-[4px] rounded-[22px] max-w-[95px] ${
                                                          plan?.status === "Pending"
                                                            ? "bg-[#FFFAE4] border border-[#FFCC00]"
                                                            : plan?.status === "In Progress"
                                                              ? "bg-[#F7F2F2] border border-[#C8CDD9]"
                                                              : plan?.status === "Completed"
                                                                ? "bg-[#E7FFF8] border border-[#00D299]"
                                                                : "bg-[#F7F2F2] border border-[#C8CDD9]"
                                                        }`}
                                                      >
                                                        {plan?.status || "--"}
                                                      </p>
                                                    </div>
                                                  </div>
                                                </div>
                                              </div>
                                            ))}
                                            {plans.length > 2 && (
                                              <button
                                                className="w-full border border-[#1D2D39] font-[Montserrat] font-medium text-[16px] leading-[100%] text-[#1D2D39] py-[12px] rounded-[6px] hover:bg-gray-50 transition-colors"
                                                onClick={(e) => {
                                                  e.stopPropagation();
                                                  toggleExpandCase(treatment._id);
                                                }}
                                              >
                                                {isExpanded ? "Show Less" : "View All Treatment Plans"}
                                              </button>
                                            )}
                                          </div>
                                        )}
                                      </TreatmentCard>
                                    </div>
                                  );
                                })}
                            </div>
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                  {fetchedTreatments?.length > 0 && (
                    <ModalFooter className="border-t border-[#E5E7EB] px-6 py-4">
                      <Button
                        className="Modal-cancel-button px-[18px] py-[10px]"
                        variant="bordered"
                        onPress={handleClose}
                      >
                        Cancel
                      </Button>
                      <Button
                        className="Modal-submit-button px-[18px] py-[10px] disabled:opacity-50 disabled:cursor-not-allowed"
                        disabled={!selectedTreatmentId || updateMutation.isPending}
                        onPress={handleContinueWithTreatment}
                      >
                        Continue With Selected Treatment
                      </Button>
                    </ModalFooter>
                  )}
                </>
              )}
            </>
          )}
        </ModalContent>
      </Modal>
      <AddAppointmentDrawer
        initialDoctorId={filterDoctor || teamDrId}
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        onSuccess={() => refetch()}
      />

      {/* WelcomeModal - same as Dashboard.tsx */}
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

      {/* SetupFlowModal - same as Dashboard.tsx */}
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
  </div>
  );
};

export default DrAnalytics;
