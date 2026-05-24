"use client";

import React, { useState, useRef, useEffect } from "react";
import dynamic from "next/dynamic";
import { ApexOptions } from "apexcharts";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { FiChevronRight, FiChevronDown } from "react-icons/fi";
import { AiOutlineEye, AiOutlineEyeInvisible } from "react-icons/ai";
import { IoTrendingUp, IoTrendingDown } from "react-icons/io5";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";

import API from "@/APIs/API";
import { useAuth } from "@/app/context/AuthContext";
import DateFilter from "@/components/Common/DateFilter/DateFilter";
import {
  DateRangeKey,
  getDateRange,
} from "@/components/Common/DateAndTime/ConvertTimeAmPm";

const Chart = dynamic(() => import("react-apexcharts"), { ssr: false });
const API_URL = process.env.NEXT_PUBLIC_API_URL;

// ── Fetch helper ──────────────────────────────────────────────────────────────
const fetchAnalytics = async (endpoint: string, params?: Record<string, any>) => {
  const res = await API.get(`${API_URL}/${endpoint}`, { params });
  return res.data;
};

// ── Types ─────────────────────────────────────────────────────────────────────
interface KPICardProps {
  title: string;
  value: string;
  trend: number;
  trendLabel: string;
  icon: string;
  iconBgColor: string;
  isPositive?: boolean;
  onToggleReveal?: () => void;
  isRevealed?: boolean;
}

// ── KPI Card ──────────────────────────────────────────────────────────────────
const KPICard: React.FC<KPICardProps> = ({ title, value, trend, trendLabel, icon, iconBgColor, isPositive = true, onToggleReveal, isRevealed }) => (
  <div className="p-4 bg-white rounded-[12px] border border-[#E8EDF2] flex flex-col gap-3 h-[137px] relative overflow-hidden hover:shadow-lg transform transition-all duration-300">
    {/* Background decoration */}
    <div className="absolute top-0 left-0 w-full h-full pointer-events-none" style={{ background: "radial-gradient(ellipse 100% 100% at 50% 0%, rgba(0,210,153,0.2) 0%, transparent 70%)" }} />
    <div className="flex items-center justify-between relative z-10">
      <span className="text-[16px] text-[#1D2D39] font-normal">{title}</span>
      <div className={`w-8 h-8 ${iconBgColor} rounded-[8px] flex items-center justify-center`}>
        <Image alt={title} height={18} src={icon} width={18} />
      </div>
    </div>
    <div className="flex flex-col gap-1 relative z-10">
      <div className="flex items-center gap-2">
        <span className="text-[24px] font-semibold text-[#1D2D39]">{value}</span>
        {onToggleReveal && (
          <button onClick={onToggleReveal} className="text-[#94A3B8] hover:text-[#64748B] flex-shrink-0 transition-colors">
            {isRevealed ? <AiOutlineEyeInvisible size={18} /> : <AiOutlineEye size={18} />}
          </button>
        )}
        <span className={`flex items-center gap-0.5 text-[12px] font-medium px-2 py-0.5 rounded-full ${isPositive ? "text-[#5C9837] bg-[#CDFEE8]" : "text-[#E11D48] bg-[#FFF1F2]"}`}>
          {isPositive ? <IoTrendingUp className="text-[11px]" /> : <IoTrendingDown className="text-[11px]" />}
          {trend}%
        </span>
      </div>
      <span className="text-[12px] font-normal text-[#85969F]">{trendLabel}</span>
    </div>
  </div>
);

// ── Mini Stat Card ────────────────────────────────────────────────────────────
const MiniStat: React.FC<{ label: string; value: string; icon: string; bgColor: string; trend?: number }> = ({ label, value, icon, bgColor, trend }) => {
  const isPositive = trend !== undefined ? trend >= 0 : true;
  return (
    <div className="p-3 bg-[#F8FAFC] rounded-[8px] flex items-center justify-between hover:shadow-lg transform transition-all duration-300">
      <div className="flex flex-col gap-0.5">
        <span className="text-[16px] font-normal text-[#1D2D39]">{label}</span>
        <div className="flex items-center gap-2">
          <span className="text-[18px] font-semibold text-[#1D2D39]">{value}</span>
          {trend !== undefined && (
            <span className={`flex items-center gap-0.5 text-[12px] font-medium px-2 py-0.5 rounded-[4px] ${isPositive ? "text-[#5C9837] bg-[#EAFFF6]" : "text-[#E11D48] bg-[#FFF1F2]"}`}>
              {isPositive ? <IoTrendingUp className="text-[10px]" /> : <IoTrendingDown className="text-[10px]" />}
              {Math.abs(trend)}%
            </span>
          )}
        </div>
      </div>
      <div className={`w-8 h-8 ${bgColor} rounded-[6px] flex items-center justify-center border border-[#E2E8F0]`}>
        <Image alt={label} height={18} src={icon} width={18} />
      </div>
    </div>
  );
};

// ── Week helpers ──────────────────────────────────────────────────────────────
const WEEK_DAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

/** Normalise an API response so it always contains all 7 week-day labels. */
const normalizeToWeek = (
  labels: string[],
  series: number[][]
): { labels: string[]; series: number[][] } => {
  if (!labels || labels.length === 0) return { labels, series };

  // If it contains week markers (e.g., Week 1, Week 2, W1, W2), format and pass through
  if (labels.some((l) => l.startsWith("Week ") || /^W\d+$/.test(l))) {
    return { 
      labels: labels.map(l => l.replace(/^W(\d+)$/, 'Week $1')), 
      series 
    };
  }

  // Only normalize if EVERY label looks like a weekday ("Mon", "Tue" etc.)
  const isWeekdays = labels.every((l) => WEEK_DAYS.some((d) => l.startsWith(d)));
  if (!isWeekdays) {
    return { labels, series };
  }

  // Already a perfect 7-day week
  if (labels.length === 7) return { labels, series };

  // For partial short weekday lists (length < 7), map to Mon-Sun
  if (labels.length < 7) {
    const seriesOut = WEEK_DAYS.map((day) => {
      const idx = labels.findIndex((l) => l.startsWith(day));
      return series.map((s) => (idx !== -1 ? s[idx] ?? 0 : 0));
    });

    return {
      labels: WEEK_DAYS,
      series: series.map((_, si) => seriesOut.map((row) => row[si])),
    };
  }

  return { labels, series };
};

// ── Revenue vs Expenses Chart ─────────────────────────────────────────────────
const RevenueExpensesChart: React.FC<{
  labels: string[];
  revenue: number[];
  expenses: number[];
}> = ({ labels, revenue, expenses }) => {
  const normalized = normalizeToWeek(labels, [revenue, expenses]);

  const data = normalized.labels.map((label, i) => ({
    name: label,
    Expense: normalized.series[1][i] || 0,
    Income: normalized.series[0][i] || 0,
  }));

  const CustomTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      const exp = payload.find((p: any) => p.dataKey === "Expense")?.value || 0;
      const inc = payload.find((p: any) => p.dataKey === "Income")?.value || 0;
      return (
        <div className="bg-white rounded-lg p-3 shadow-lg border border-gray-200 min-w-[160px]">
          <div className="text-sm font-semibold text-gray-800 mb-2">{label}</div>
          <div className="flex items-center gap-2 mb-1">
            <div className="w-2.5 h-2.5 rounded" style={{ background: "#292D30" }} />
            <span className="text-xs text-gray-500 flex-1">Expense</span>
            <span className="text-xs font-semibold text-gray-800">₹{exp.toLocaleString('en-IN')}</span>
          </div>
          <div className="flex items-center gap-2">
            <div className="w-2.5 h-2.5 rounded" style={{ background: "linear-gradient(180deg, #00D299, #006C4F)" }} />
            <span className="text-xs text-gray-500 flex-1">Income</span>
            <span className="text-xs font-semibold text-gray-800">₹{inc.toLocaleString('en-IN')}</span>
          </div>
        </div>
      );
    }
    return null;
  };

  return (
    <div className="w-full h-[280px] chart-container">
      <ResponsiveContainer width="100%" height="100%" debounce={300}>
        <BarChart data={data} barGap={8} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
          <defs>
            <linearGradient id="expenseGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="41.19%" stopColor="#000000" />
              <stop offset="100%" stopColor="#922525" />
            </linearGradient>
            <linearGradient id="incomeGradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="16.49%" stopColor="#00D299" />
              <stop offset="100%" stopColor="#006C4F" />
            </linearGradient>
          </defs>
          <CartesianGrid strokeDasharray="4 4" stroke="#F1F5F9" vertical={false} />
          <XAxis
            dataKey="name"
            axisLine={false}
            tickLine={false}
            tick={{ fill: "#85969F", fontSize: 13, fontFamily: "Inter, sans-serif" }}
            dy={10}
          />
          <YAxis
            axisLine={false}
            tickLine={false}
            tick={{ fill: "#85969F", fontSize: 12, fontFamily: "Inter, sans-serif" }}
            tickFormatter={(v) => `${(v / 1000).toFixed(0)}K`}
          />
          <Tooltip content={<CustomTooltip />} cursor={{ fill: "#CAF6EA", rx: 10, ry: 10, radius: 20 }} />
          <Legend
            verticalAlign="bottom"
            align="center"
            content={(props) => {
              const { payload } = props;
              return (
                <div className="flex items-center justify-center gap-6 pt-5">
                  {payload?.map((entry: any, index: number) => (
                    <div key={`item-${index}`} className="flex items-center gap-2">
                      <svg width="24" height="12" viewBox="0 0 24 12">
                        <rect width="24" height="12" rx="6" fill={entry.color} />
                      </svg>
                      <span className="text-[13px] text-[#6B7280] font-medium" style={{ fontFamily: "Inter, sans-serif" }}>{entry.value}</span>
                    </div>
                  ))}
                </div>
              );
            }}
          />
          <Bar
            dataKey="Expense"
            fill="url(#expenseGradient)"
            radius={[22, 22, 22, 22]}
            maxBarSize={40}
            isAnimationActive={false}
          />
          <Bar
            dataKey="Income"
            fill="url(#incomeGradient)"
            radius={[22, 22, 22, 22]}
            maxBarSize={40}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
};

// ── Appointment Trends Chart ──────────────────────────────────────────────────
const AppointmentTrendsChart: React.FC<{ labels: string[]; data: number[] }> = ({ labels: rawLabels, data }) => {
  const labels = rawLabels.map(l => l.replace(/^W(\d+)$/, 'Week $1'));
  const maxValue = Math.max(...(data.length ? data : [0]), 5);
  const chartMax = Math.ceil(maxValue / 5) * 5 + 5;
  const backgroundData = labels.map(() => chartMax);

  const options: ApexOptions = {
    chart: { 
      type: "line", 
      height: 220, 
      toolbar: { show: false }, 
      fontFamily: "Inter, sans-serif",
      animations: {
        enabled: true,
        dynamicAnimation: {
          enabled: false
        }
      },
      dropShadow: {
        enabled: true,
        enabledOnSeries: [0],
        top: 4,
        left: 0,
        blur: 4,
        color: "#00D299",
        opacity: 0.3
      },
      events: {
        mounted: (chartContext) => {
          setTimeout(() => {
            const el = chartContext.el;
            if (!el) return;
            const areaSeries = el.querySelector('.apexcharts-area-series');
            const barSeries = el.querySelector('.apexcharts-bar-series');
            if (areaSeries && barSeries && barSeries.parentNode && barSeries.nextSibling !== areaSeries) {
              barSeries.parentNode.insertBefore(barSeries, areaSeries);
            }
          }, 50);
        },
        updated: (chartContext) => {
          setTimeout(() => {
            const el = chartContext.el;
            if (!el) return;
            const areaSeries = el.querySelector('.apexcharts-area-series');
            const barSeries = el.querySelector('.apexcharts-bar-series');
            if (areaSeries && barSeries && barSeries.parentNode && barSeries.nextSibling !== areaSeries) {
              barSeries.parentNode.insertBefore(barSeries, areaSeries);
            }
          }, 50);
        }
      }
    },
    colors: ["#00D299", "#F8FAFC"],
    fill: { 
      type: ["gradient", "solid"], 
      gradient: { 
        shadeIntensity: 1, 
        opacityFrom: 0.5, 
        opacityTo: 0.05, 
        stops: [0, 100] 
      },
      opacity: [1, 1] 
    },
    plotOptions: {
      bar: {
        columnWidth: "40%",
        borderRadius: 8,
        borderRadiusApplication: "end"
      }
    },
    dataLabels: { enabled: false },
    stroke: { curve: "smooth", width: [4, 0] },
    xaxis: {
      categories: labels,
      labels: { style: { colors: "#85969F", fontSize: "12px" } },
      axisBorder: { show: false }, axisTicks: { show: true },
      tooltip: { enabled: false },
      crosshairs: { show: false }
    },
    yaxis: { 
      max: chartMax,
      labels: { 
        style: { colors: "#85969F", fontSize: "12px" },
        formatter: (val) => Math.round(val).toString()
      } 
    },
    grid: { borderColor: "#F1F5F9", strokeDashArray: 4 },
    legend: { show: false },
    states: { 
      hover: { filter: { type: "none" } }, 
      active: { filter: { type: "none" } } 
    },
    markers: { size: [0, 0], colors: ["#00D299", "transparent"], strokeColors: ["#fff", "transparent"], strokeWidth: 2, hover: { size: 6 } },
    tooltip: { 
      theme: "light",
      shared: true,
      intersect: false,
      enabledOnSeries: [0],
      custom: function ({ series, dataPointIndex }) {
        const val = series[0] ? series[0][dataPointIndex] : 0;
        const day = labels[dataPointIndex] || "";
        return `<div style="background: #ffffff; box-shadow: 0px 4px 15px rgba(0, 0, 0, 0.08); border-radius: 8px; padding: 6px 12px; font-family: 'Inter', sans-serif; font-size: 13px; font-weight: 600; color: #1D2D39; position: relative; pointer-events: none; overflow: visible; margin-bottom: 8px; display: flex; align-items: center; justify-content: center;">${day} <span style="font-weight: 400; color: #CBD5E1; margin: 0 6px;">|</span> ${val}<div style="position: absolute; bottom: -4px; left: 50%; transform: translateX(-50%) rotate(45deg); width: 8px; height: 8px; background: #ffffff;"></div></div>`;
      }
    },
  };

  return (
    <div className="w-full relative appointment-trends-chart chart-container">
      <style dangerouslySetInnerHTML={{ __html: `
        .appointment-trends-chart .apexcharts-tooltip.apexcharts-theme-light {
          background: transparent !important;
          border: none !important;
          box-shadow: none !important;
        }
      `}} />
      <Chart 
        height={220} 
        options={options} 
        series={[
          { name: "Appointments", type: "area", data },
          { name: "Background", type: "column", data: backgroundData }
        ]} 
        type="line" 
      />
    </div>
  );
};

// ── Payment Mode Chart ────────────────────────────────────────────────────────
const PaymentModeChart: React.FC<{
  upi: { amount: number; percentage: number };
  cash: { amount: number; percentage: number };
  card: { amount: number; percentage: number };
  total: number;
  dateLabel: string;
}> = ({ upi, cash, card, total, dateLabel }) => {
  const fmt = (n: number) =>
    new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 0,
    }).format(n || 0);
  const options: ApexOptions = {
    chart: { 
      type: "donut", 
      height: 247,
      animations: {
        enabled: true,
        dynamicAnimation: {
          enabled: false
        }
      }
    },
    labels: ["UPI", "Cash", "Card"],
    colors: ["#00d299", "#ac81f3", "#fbe288"],
    fill: {
      type: "gradient",
      gradient: {
        shade: "light",
        type: "vertical",
        shadeIntensity: 0,
        gradientToColors: [ "#006c4f", "#634b8d", "#a39461"],
        inverseColors: false,
        opacityFrom: .8,
        opacityTo: 1,
        stops: [0, 100],
      },
    },
    dataLabels: {
      enabled: true,
      formatter: (val: number) => `${Math.round(val)}%`,
      style: { fontSize: "14px", fontFamily: "Montserrat, sans-serif", fontWeight: "400", colors: ["#fff", "#fff", "#fff", "#fff"] },
      dropShadow: { enabled: false },
    },
    legend: { show: false },
    plotOptions: {
      pie: {
        donut: {
          size: "65%",
          labels: {
            show: true,
            total: {
              show: true,
              label: dateLabel,
              fontSize: "14px",
              fontFamily: "Montserrat, sans-serif",
              color: "#475569",
              formatter: () => fmt(total),
            },
            value: {
              fontSize: "18px",
              fontWeight: 500,
              fontFamily: "Montserrat, sans-serif",
              color: "#292d30",
              formatter: (val: any) => fmt(Number(val)),
            },
          },
        },
      },
    },
    stroke: { show: false },
    tooltip: {
      y: {
        formatter: (val: number) => fmt(val),
      },
    },
  };

  const series = [upi.amount, cash.amount, card.amount];
  const hasData = total > 0;

  const legendItems = [
    { label: "UPI", data: upi, from: "#00d299", to: "#006c4f" },
    { label: "Cash", data: cash, from: "#ac81f3", to: "#634b8d" },
    { label: "Card", data: card, from: "#fbe288", to: "#a39461" },
  ];

  return (
    <div className="flex items-center gap-6">
      <div className="shrink-0 relative">
        {/* Center shadow behind the donut */}
        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
          <div className="w-[125px] h-[125px] rounded-full shadow-[0_8px_32px_rgba(0,0,0,0.4)]" />
        </div>
        {hasData ? (
          <Chart height={247} width={247} options={options} series={series} type="donut" />
        ) : (
          <div className="h-[247px] w-[247px] flex items-center justify-center text-[13px] text-[#85969F]">No payment data</div>
        )}
      </div>
      <div className="flex flex-col gap-[14px] flex-1">
        {legendItems.map((item) => (
          <div key={item.label} className="bg-[#f8fafc] flex items-center gap-[8px] p-[8px] rounded-[4px] w-full">
            <div className="flex flex-1 items-center gap-[10px]">
              <div
                className="h-[14px] w-[15px] rounded-[2px] shrink-0"
                style={{ background: `linear-gradient(to bottom, ${item.from}, ${item.to})` }}
              />
              <span className="text-[#1d2d39] text-[16px] capitalize font-normal">{item.label}</span>
            </div>
            <span className="text-[#1d2d39] text-[16px] font-semibold whitespace-nowrap">{fmt(item.data.amount)}</span>
          </div>
        ))}
      </div>
    </div>
  );
};

// ── Branch Card ───────────────────────────────────────────────────────────────
const BranchCard: React.FC<{
  name: string;
  revenue: string;
  appointments: string;
  checkins: string;
  staff: string;
  logo?: string;
  clinicIcon?: string;
}> = ({ name, revenue, appointments, checkins, staff, logo, clinicIcon }) => (
  <Link href="/settings?setup=branches" className="block p-3 bg-white border border-[#E2E8F0] rounded-[8px] hover:bg-[#F8FAFC] transition duration-300">
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-[8px] flex items-center justify-center bg-[#F8FAFC] border border-[#E2E8F0] overflow-hidden">
          {logo || clinicIcon ? (
            <Image
              alt={name}
              height={40}
              src={logo || clinicIcon || "/Kpi-Appointments-Icon.svg"}
              width={40}
              className="object-contain"
            />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-white font-bold text-[14px]">
              {name.charAt(0).toUpperCase()}
            </div>
          )}
        </div>
        <div className="flex flex-col gap-0.5">
          <span className="text-[14px] font-semibold text-[#1D2D39]">{name}</span>
          <span className="text-[14px] text-[#85969F]">Revenue <span className="text-[#1D2D39] font-medium">{revenue}</span></span>
        </div>
      </div>
      <div className="flex items-center gap-6 text-[14px]">
        <span className="text-[#85969F]">Appointments <span className="text-[#1D2D39] font-medium">{appointments}</span></span>
        <span className="text-[#85969F]">Check-ins <span className="text-[#1D2D39] font-medium">{checkins}</span></span>
        <span className="text-[#85969F]">Staff <span className="text-[#1D2D39] font-medium">{staff}</span></span>
        <FiChevronRight className="text-[#C8CDD9]" />
      </div>
    </div>
  </Link>
);

// ── Doctor Row ────────────────────────────────────────────────────────────────
const DoctorRow: React.FC<{ rank: number; name: string; checkins: string; appointments: string; revenue: string; profileImg?: string | null; branchLogo?: string | null; clinicIcon?: string | null }> = ({ rank, name, checkins, appointments, revenue, profileImg, branchLogo, clinicIcon }) => {
  const rankColor = rank === 1 ? "bg-[#FEF3C7] text-[#D97706]" : rank === 2 ? "bg-[#E2E8F0] text-[#64748B]" : rank === 3 ? "bg-[#FDE68A] text-[#B45309]" : "bg-[#F1F5F9] text-[#85969F]";
  
  const displayImage = profileImg || branchLogo || clinicIcon;
  
  return (
    <div className="flex items-center py-2.5 border-b border-[#F1F5F9] last:border-0 px-3 hover:bg-[#F8FAFC] transition duration-300">
      <div className={`w-5 h-5 rounded-[4px] flex items-center justify-center text-[11px] font-bold mr-3 ${rankColor}`}>{rank}</div>
      <div className="flex-1 flex items-center gap-2">
        <div className="w-8 h-8 rounded-full bg-[#E2E8F0] flex items-center justify-center text-[14px] text-[#85969F] font-medium overflow-hidden border border-[#E2E8F0]">
          {displayImage ? (
            <Image alt={name} height={32} src={displayImage} width={32} className="w-full h-full object-cover" />
          ) : (
            name.charAt(0)
          )}
        </div>
        <span className="text-[14px] text-[#1D2D39]">{name}</span>
      </div>
      <div className="w-40 text-center text-[14px] text-[#1D2D39] font-normal">{checkins}</div>
      <div className="w-40 text-center text-[14px] text-[#1D2D39] font-normal">{appointments}</div>
      <div className="w-20 text-right text-[14px] text-[#1D2D39] font-medium">{revenue}</div>
    </div>
  );
};

// ── Review Bar ────────────────────────────────────────────────────────────────
const ReviewBar: React.FC<{ label: string; percentage: number; count: number }> = ({ label, percentage, count }) => {
  const gradientMap: Record<string, string> = {
    Excellent: "linear-gradient(90deg, #00D299 0%, #006C4F 100%)",
    Good: "linear-gradient(90deg, #347CF1 0%, #1E488B 100%)",
    Bad: "linear-gradient(90deg, #8F0A0A 0%, #B91F1F 100%)",
  };
  const gradient = gradientMap[label] || "#E2E8F0";

  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[14px] font-medium text-[#1D2D39]">{label}</span>
      <div className="flex items-center gap-3">
        <div className="flex-1 h-4 bg-[#F1F5F9] rounded-full overflow-hidden">
          <div 
            className="h-full rounded-full hover:brightness-110 transition-all duration-500" 
            style={{ width: `${percentage}%`, backgroundImage: gradient }} 
          />
        </div>
        <div className="flex items-center gap-1.5 text-[13px] whitespace-nowrap min-w-[75px] justify-end">
           <span className="font-bold text-[#1D2D39]">{percentage}%</span>
           <span className="text-[#85969F]">({count})</span>
        </div>
      </div>
    </div>
  );
};

// ── Skeleton for lazy-loaded sections ────────────────────────────────────────
const SectionSkeleton = () => (
  <div className="animate-pulse">
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
      {/* Appointment Trends + Payment Mode */}
      <div className="p-4 bg-white rounded-[12px] border border-[#E8EDF2]">
        <div className="flex items-center justify-between mb-4">
          <div className="h-4 w-32 bg-[#E8EDF2] rounded" />
        </div>
        <div className="h-[220px] bg-[#E8EDF2] rounded" />
      </div>
      <div className="p-4 bg-white rounded-[12px] border border-[#E8EDF2]">
        <div className="flex items-center justify-between mb-4">
          <div className="h-4 w-40 bg-[#E8EDF2] rounded" />
        </div>
        <div className="h-[220px] bg-[#E8EDF2] rounded" />
      </div>
    </div>
    {/* Branch Operations + Top Doctors */}
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mt-5">
      <div className="p-4 bg-white rounded-[12px] border border-[#E8EDF2]">
        <div className="h-4 w-32 bg-[#E8EDF2] rounded mb-4" />
        <div className="grid grid-cols-3 gap-3 mb-4">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-20 bg-[#E8EDF2] rounded-[8px]" />
          ))}
        </div>
        <div className="space-y-2">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-14 bg-[#E8EDF2] rounded-[8px]" />
          ))}
        </div>
      </div>
      <div className="p-4 bg-white rounded-[12px] border border-[#E8EDF2]">
        <div className="h-4 w-48 bg-[#E8EDF2] rounded mb-4" />
        <div className="space-y-3">
          {[1, 2, 3, 4, 5].map((i) => (
            <div key={i} className="h-10 bg-[#E8EDF2] rounded" />
          ))}
        </div>
      </div>
    </div>
    {/* Reviews + Inventory */}
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 mt-5">
      <div className="p-4 bg-white rounded-[12px] border border-[#E8EDF2]">
        <div className="h-4 w-40 bg-[#E8EDF2] rounded mb-4" />
        <div className="h-[160px] bg-[#E8EDF2] rounded" />
      </div>
      <div className="p-4 bg-white rounded-[12px] border border-[#E8EDF2]">
        <div className="h-4 w-44 bg-[#E8EDF2] rounded mb-4" />
        <div className="space-y-3">
          <div className="h-32 bg-[#E8EDF2] rounded-[8px]" />
          <div className="h-24 bg-[#E8EDF2] rounded-[8px]" />
        </div>
      </div>
    </div>
  </div>
);

// ── Main AdminAnalytics ───────────────────────────────────────────────────────
const AdminAnalytics = () => {
  const router = useRouter();
  const { userData }: { userData: any } = useAuth();
  const [selectedFilter, setSelectedFilter] = useState<string>(DateRangeKey.Last7Days);
  const [dateRange, setDateRange] = useState<{ start: string; end: string } | null>(
    getDateRange(DateRangeKey.Last7Days)
  );
  const [shouldLoadLazySections, setShouldLoadLazySections] = useState(false);
  const [revenueVisible, setRevenueVisible] = useState(false);
  const loadMoreRef = useRef<HTMLDivElement>(null);

  const handleFilterChange = (filter: string, customRange?: { start: string; end: string }) => {
    setSelectedFilter(filter);
    setDateRange(filter === "custom" && customRange ? customRange : getDateRange(filter as DateRangeKey));
  };

  // ── Intersection Observer for lazy loading ──────────────────────────────────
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

  // ── Queries ─────────────────────────────────────────────────────────────────
  const params = dateRange
    ? {
        start: dateRange.start,
        end: dateRange.end,
        startDate: dateRange.start,
        endDate: dateRange.end,
      }
    : undefined;

  // Initial queries (loaded immediately)
  const { data: financialData, isLoading: finLoading } = useQuery({
    queryKey: ["analytics/admin/financial", params],
    queryFn: () => fetchAnalytics("analytics/admin/financial", params),
    enabled: !!dateRange,
    staleTime: 10 * 60 * 1000, // 10 min
  });

  const { data: apptData, isLoading: apptLoading } = useQuery({
    queryKey: ["analytics/admin/appointments-patients", params],
    queryFn: () => fetchAnalytics("analytics/admin/appointments-patients", params),
    enabled: !!dateRange,
    staleTime: 3 * 60 * 1000, // 3 min
  });

  const { data: branchData, isLoading: branchLoading } = useQuery({
    queryKey: ["analytics/admin/branches", params],
    queryFn: () => fetchAnalytics("analytics/admin/branches", params),
    enabled: !!dateRange,
    staleTime: 10 * 60 * 1000,
  });

  const { data: inventoryData, isLoading: inventoryLoading } = useQuery({
    queryKey: ["analytics/admin/inventory-alerts"],
    queryFn: () => fetchAnalytics("analytics/admin/inventory-alerts"),
    staleTime: 5 * 60 * 1000,
  });

  // Lazy-loaded queries (only fetch when scrolling down)
  const { data: reviewsData, isLoading: reviewsLoading } = useQuery({
    queryKey: ["analytics/admin/reviews", params],
    queryFn: () => fetchAnalytics("analytics/admin/reviews", params),
    enabled: !!dateRange && shouldLoadLazySections,
    staleTime: 5 * 60 * 1000,
  });

  // ── Derived data ─────────────────────────────────────────────────────────────
  const kpi = financialData?.kpi || {};
  const rawRevVsExp = financialData?.revenueVsExpenses || { labels: [] as string[], revenue: [] as number[], expenses: [] as number[] };
  // Always show all 7 week days on the Revenue vs Expenses chart
  const revVsExpWeek = normalizeToWeek(rawRevVsExp.labels, [rawRevVsExp.revenue, rawRevVsExp.expenses]);
  const revVsExp = { labels: revVsExpWeek.labels, revenue: revVsExpWeek.series[0], expenses: revVsExpWeek.series[1] };
  const payMode = financialData?.paymentMode || { upi: { amount: 0, percentage: 0 }, cash: { amount: 0, percentage: 0 }, card: { amount: 0, percentage: 0 }, bankTransfer: { amount: 0, percentage: 0 }, total: 0 };
  const apptTrends = apptData?.appointmentTrends || { labels: ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"], data: [0, 0, 0, 0, 0, 0, 0] };
  const orgStats = branchData?.orgStats || {};
  const reviews = reviewsData || { total: 0, excellent: { count: 0, percentage: 0 }, good: { count: 0, percentage: 0 }, bad: { count: 0, percentage: 0 }, averageRating: 0 };

  const fmt = (n: number) => `₹${(n || 0).toLocaleString("en-IN")}`;
  const loading = (v: any, str: string) => (str ? "..." : v);

  const getTrendLabel = (filter: string) => {
    if (filter === DateRangeKey.Today) {
      return "Compared to Yesterday";
    }

    if (filter === DateRangeKey.ThisMonth) {
      return "Compared to Last Month";
    }

    if (filter === DateRangeKey.Yesterday) {
      return "Compared to Last Day";
    }

    if (filter === DateRangeKey.Last7Days) {
      return "Compared to Previous 7 Days";
    }
    return `Compared to ${filter}`;
  };

  return (
    <div className="flex flex-col gap-5">
      {/* Header */}
      <div className="flex flex-col xl:flex-row gap-4 xl:items-center xl:justify-between">
        <h4 className="font-raleway font-semibold text-[24px] md:text-[26px] text-[#1D2D39]">Admin Dashboard</h4>
        <DateFilter selectedFilter={selectedFilter} onFilterChange={handleFilterChange} />
      </div>

      {/* Top KPI Cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
        <KPICard icon="/Kpi-Revenue-Icon.svg" isPositive={(kpi.trendRevenue || 0) >= 0} title="Total Income" trend={Math.abs(kpi.trendRevenue || 0)} trendLabel={getTrendLabel(selectedFilter)} value={finLoading ? "..." : (revenueVisible ? fmt(kpi.totalRevenue) : "••••")} iconBgColor="bg-[#FDE9D6]" onToggleReveal={() => setRevenueVisible(v => !v)} isRevealed={revenueVisible}/>
        <KPICard icon="/Kpi-Revenue-Icon.svg" isPositive={(kpi.trendExpense || 0) <= 0} title="Total Expense" trend={Math.abs(kpi.trendExpense || 0)} trendLabel={getTrendLabel(selectedFilter)} value={finLoading ? "..." : fmt(kpi.totalExpense)} iconBgColor="bg-[#F1F0FF]"/>
        <KPICard icon="/growth-arrow-purple.svg" isPositive={(kpi.profitMargin || 0) >= 0} title="Profit Percentage" trend={Math.abs(kpi.profitMargin || 0)} trendLabel={getTrendLabel(selectedFilter)} value={finLoading ? "..." : `${Math.abs(kpi.profitMargin || 0)}%`} iconBgColor="bg-[#FADAFF]"/>
        <KPICard icon="/growth-arrow-biege.svg" isPositive={(kpi.trendDiscount || 0) <= 0} title="Discounts Given" trend={Math.abs(kpi.trendDiscount || 0)} trendLabel={getTrendLabel(selectedFilter)} value={finLoading ? "..." : fmt(Math.abs(kpi.discountsGiven))} iconBgColor="bg-[#FDE9D6]"/>
        <KPICard icon="/growth-arrow-biege.svg" isPositive={false} title="Outstanding" trend={0} trendLabel={getTrendLabel(selectedFilter)} value={finLoading ? "..." : fmt(kpi.outstandingPayments)} iconBgColor="bg-[#FDE9D6]"/>
      </div>

      {/* Row 2: Mini Stats + Revenue Chart + Alerts */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Patients & Appointments Sidebar */}
        <div className="lg:col-span-3 p-4 bg-white rounded-[12px] border border-[#E8EDF2]">
          <h5 className="text-[18px] font-semibold text-[#1D2D39] mb-4">Patients & Appointments</h5>
          <div className="flex flex-col gap-3">
            <MiniStat icon="/Kpi-CheckIn-Icon.svg" label="Check-ins" value={apptLoading ? "..." : String(apptData?.miniStats?.checkins || 0)} bgColor="bg-[#CBD5E1]" trend={apptData?.miniStats?.trendCheckIns} />
            <MiniStat icon="/Kpi-Appointments-Icon.svg" label="Appointments" value={apptLoading ? "..." : String(apptData?.miniStats?.appointments || 0)} bgColor="bg-[#CBD5E1]" trend={apptData?.miniStats?.trendAppointments} />
            <MiniStat icon="/patients-icon.svg" label="Active Patients" value={apptLoading ? "..." : String(apptData?.miniStats?.activePatients || 0)} bgColor="bg-[#CBD5E1]" />
            <MiniStat icon="/Kpi-CheckIn-Icon.svg" label="New Patients" value={apptLoading ? "..." : String(apptData?.miniStats?.newLeads || 0)} bgColor="bg-[#CBD5E1]" />
          </div>
        </div>

        {/* Revenue vs Expenses Chart — real data */}
        <div className="lg:col-span-7 p-4 bg-white rounded-[12px] border border-[#E8EDF2] min-w-0 overflow-hidden">
          <div className="flex items-center justify-between mb-4">
            <h5 className="text-[18px] font-semibold text-[#1D2D39]">Revenue vs Expenses</h5>
          </div>
          {finLoading ? (
            <div className="h-[280px] flex items-center justify-center text-[13px] text-[#85969F]">Loading...</div>
          ) : (
            <RevenueExpensesChart key={selectedFilter} expenses={revVsExp.expenses} labels={revVsExp.labels} revenue={revVsExp.revenue} />
          )}
        </div>

        {/* Alerts Sidebar */}
        <div className="lg:col-span-2 p-4 bg-white rounded-[12px] border border-[#E8EDF2]">
          <h5 className="text-[18px] font-semibold text-[#1D2D39] mb-4">Alerts</h5>
          <div className="flex flex-col gap-3">
            <div className="p-3 bg-[#FFFFFF] border border-[#FDE68A] rounded-[8px]">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[12px] text-[#92400E] font-medium">Low Stock Items</span>
                <span className="text-[10px] bg-[#FDE68A] text-[#92400E] px-1.5 py-0.5 rounded font-medium">!</span>
              </div>
              <p className="text-[18px] font-bold text-[#1D2D39]">{inventoryLoading ? "..." : `${inventoryData?.alerts?.lowStockCount || 0} Items`}</p>
            </div>
            <div className="p-3 bg-[#FFFFFF] border border-[#FECACA] rounded-[8px]">
              <div className="flex items-center gap-2 mb-1">
                <span className="text-[12px] text-[#9F1239] font-medium">Out Of Stock</span>
                <span className="text-[10px] bg-[#FECACA] text-[#9F1239] px-1.5 py-0.5 rounded font-medium">!</span>
              </div>
              <p className="text-[18px] font-bold text-[#1D2D39]">{inventoryLoading ? "..." : `${inventoryData?.alerts?.outOfStockCount || 0} Items`}</p>
            </div>
          </div>
        </div>
      </div>

      {/* Lazy load trigger point */}
      <div ref={loadMoreRef} className={`${shouldLoadLazySections ? "hidden" : "h-10 flex items-center justify-center"}`}>
        {!shouldLoadLazySections && (
          <div className="flex items-center gap-3 text-[13px] text-[#85969F]">
            <div className="animate-pulse">Scroll to load more analytics</div>
          </div>
        )}
      </div>

      {/* Row 3-5: Lazy-loaded sections */}
      {shouldLoadLazySections ? (
        <>
          {/* Row 3: Appointment Trends + Payment Mode */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="p-4 bg-white rounded-[12px] border border-[#E8EDF2] min-w-0 overflow-hidden">
              <h5 className="text-[18px] font-semibold text-[#1D2D39] mb-4">Appointment Trends</h5>
              {apptLoading ? (
                <div className="h-[220px] flex items-center justify-center text-[13px] text-[#85969F]">Loading...</div>
              ) : (
                <AppointmentTrendsChart key={selectedFilter} data={apptTrends.data} labels={apptTrends.labels} />
              )}
            </div>
            <div className="p-4 bg-white rounded-[12px] border border-[#E8EDF2] min-w-0 overflow-hidden">
              <span className="text-[18px] font-semibold text-[#1D2D39] mb-4">Payment Mode Analytics</span>
              {finLoading ? (
                <div className="h-[247px] flex items-center justify-center text-[13px] text-[#85969F]">Loading...</div>
              ) : (
                <PaymentModeChart 
                  key={selectedFilter}
                  card={payMode.card} 
                  cash={payMode.cash} 
                  total={payMode.total} 
                  upi={payMode.upi} 
                  dateLabel={
                    selectedFilter === "custom" 
                      ? "Custom Range" 
                      : selectedFilter.replace(/([A-Z0-0])/g, ' $1').trim()
                  }
                />
              )}
            </div>
          </div>

          {/* Row 4: Branch Operations + Top Performing Doctors */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Branch Operations */}
            <div className="p-4 bg-white rounded-[12px] border border-[#E8EDF2]">
              <h5 className="text-[18px] font-semibold text-[#1D2D39] mb-4">Branch Operations</h5>
              <div className="grid grid-cols-3 gap-3 mb-4">
                {[
                  { label: "Branches", value: orgStats.totalBranches, icon: "/Kpi-Appointments-Icon.svg", iconbg: "bg-[#F8FAFC]"},
                  { label: "Doctors", value: orgStats.totalDoctors, icon: "/Kpi-CheckIn-Icon.svg", iconbg: "bg-[#F8FAFC]" },
                  { label: "Support Staff", value: orgStats.totalSupportStaff, icon: "/patients-icon.svg", iconbg: "bg-[#F8FAFC]" },
                ].map(({ label, value, icon, iconbg }) => (
                  <div key={label} className="p-3 bg-[#F8FAFC] rounded-[12px] hover:shadow-lg transform transition-all duration-300">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-[14px] text-[#85969F]">{label}</span>
                      <div className={`w-6 h-6 ${iconbg} rounded-[4px] flex items-center justify-center border border-[#E2E8F0]`}>
                        <Image alt={label} height={12} src={icon} width={12} />
                      </div>
                    </div>
                    <p className="text-[18px] font-bold text-[#1D2D39]">{branchLoading ? "..." : value || 0}</p>
                  </div>
                ))}
              </div>
              {branchLoading ? (
                <p className="text-[13px] text-[#85969F] py-4 text-center">Loading...</p>
              ) : (branchData?.branches || []).length === 0 ? (
                <p className="text-[13px] text-[#85969F] py-4 text-center">No branch data</p>
              ) : (
                <div className="flex flex-col gap-2">
                  {(branchData?.branches || []).map((b: any, i: number) => {
                    const colors = ["#8B5CF6", "#3B82F6", "#5C9837", "#EC4899", "#F59E0B"];
                    return (
                      <BranchCard
                        key={b.branchId || i}
                        appointments={String(b.appointments)}
                        checkins={String(b.checkins || 0)}
                        name={b.name}
                        revenue={fmt(b.revenue)}
                        staff={String(b.staffCount)}
                        logo={b.logo}
                        clinicIcon={b.clinicIcon}
                      />
                    );
                  })}
                </div>
              )}
            </div>

            {/* Top Performing Doctors */}
            <div className="p-4 bg-white rounded-[12px] border border-[#E8EDF2]">
              <h5 className="text-[18px] font-semibold text-[#1D2D39] mb-4">Top Performing Doctors</h5>
              <div className="flex flex-col">
                <div className="flex items-center py-2 px-3 bg-[#F8FAFC] rounded-[6px] mb-2 text-[15px] text-[#85969F]">
                  <div className="w-5 mr-3">#</div>
                  <div className="flex-1">Name</div>
                  <div className="w-40 text-center">Check-ins</div>
                  <div className="w-40 text-center">Appointments</div>
                  <div className="w-20 text-right">Revenue</div>
                </div>
                {apptLoading ? (
                  <p className="text-[15px] text-[#85969F] py-4 text-center">Loading...</p>
                ) : (apptData?.topDoctors || []).length === 0 ? (
                  <p className="text-[15px] text-[#85969F] py-4 text-center">No data for this period</p>
                ) : (
                  (apptData?.topDoctors || []).map((d: any) => (
                    <DoctorRow
                      key={d.doctorId || d.rank}
                      appointments={String(d.appointments)}
                      checkins={String(d.checkins)}
                      name={d.name}
                      rank={d.rank}
                      revenue={fmt(d.revenue)}
                      profileImg={d.profileImg}
                      branchLogo={d.branchLogo}
                      clinicIcon={d.clinicIcon}
                    />
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Row 5: Patient Reviews Summary + Inventory Analytics */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Patient Reviews Summary */}
            <div className="p-4 bg-white rounded-[12px] border border-[#E8EDF2]">
              <div className="flex items-center justify-between mb-4">
                <h5 className="text-[18px] font-semibold text-[#1D2D39]">Patient Reviews Summary</h5>
              </div>
              {reviewsLoading ? (
                <div className="h-[160px] flex items-center justify-center text-[13px] text-[#85969F]">Loading...</div>
              ) : (
                <>
                  <div className="flex flex-col mb-6">
                    <span className="text-[36px] font-bold text-[#1D2D39] leading-tight mb-1">{reviews.averageRating}</span>
                    <div className="flex items-center gap-2">
                       <div className="flex items-center gap-0.5">
                        {[1, 2, 3, 4, 5].map((i) => (
                          <svg key={i} className={`w-5 h-5 ${i <= Math.round(reviews.averageRating) ? "text-[#FBBF24]" : "text-[#E2E8F0]"}`} fill="currentColor" viewBox="0 0 20 20">
                            <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                          </svg>
                        ))}
                      </div>
                      <span className="text-[14px] text-[#85969F] font-medium">({reviews.total} Reviews)</span>
                    </div>
                  </div>
                  <div className="flex flex-col gap-4 mb-4">
                    <ReviewBar count={reviews.excellent.count} label="Excellent" percentage={reviews.excellent.percentage} />
                    <ReviewBar count={reviews.good.count} label="Good" percentage={reviews.good.percentage} />
                    <ReviewBar count={reviews.bad.count} label="Bad" percentage={reviews.bad.percentage} />
                  </div>
                </>
              )}
              <Link
                href="/review-dash"
                className="block w-full py-2.5 border border-[#E2E8F0] rounded-[8px] text-[13px] text-[#1D2D39] font-medium hover:bg-[#F8FAFC] transition-colors text-center"
              >
                View Review Details
              </Link>
            </div>

            {/* Inventory Analytics */}
            <div className="p-4 bg-white rounded-[12px] border border-[#E8EDF2]">
              <div className="flex items-center justify-between mb-4">
                <h5 className="text-[18px] font-semibold text-[#1D2D39]">Inventory Analytics</h5>
                <Link className="text-[12px] text-[#5C9837] font-medium hover:underline" href="/inventory">
                  View Inventory
                </Link>
              </div>
              <div className="p-3 bg-[#FFFBEB] border border-[#FDE68A] rounded-[8px] mb-3">
                <div className="flex items-center gap-2 mb-3">
                  <span className="text-[15px]">🔥</span>
                  <span className="text-[15px] font-medium text-[#92400E]">Top Used Items ({inventoryData?.topUsedItems?.length || 0})</span>
                </div>
                <div className="grid grid-cols-2 gap-3">
                  {inventoryLoading ? (
                    <p className="text-[14px] text-[#85969F] col-span-2">Loading...</p>
                  ) : (inventoryData?.topUsedItems || []).length === 0 ? (
                    <p className="text-[14px] text-[#85969F] col-span-2">No inventory data</p>
                  ) : (
                    (inventoryData?.topUsedItems || []).map((item: any, i: number) => (
                      <div key={i} className="bg-white p-2.5 rounded-[6px]">
                        <p className="text-[14px] text-[#1D2D39] font-medium truncate">{i + 1}. {item.name}</p>
                        <p className="text-[14px] text-[#85969F]">{item.units} Units</p>
                      </div>
                    ))
                  )}
                </div>
              </div>
              <Link
                href="/inventory"
                className="block w-full py-2 border border-[#E2E8F0] rounded-[6px] text-[13px] text-[#1D2D39] font-medium hover:bg-[#F8FAFC] transition-colors text-center mb-3"
              >
                View More
              </Link>
              <div className="p-3 bg-[#FFFBEB] border border-[#FDE68A] rounded-[8px]">
                <div className="flex items-center gap-2 mb-3">
                  <span className="text-[15px]">📦</span>
                  <span className="text-[15px] font-medium text-[#92400E]">Low Stock Alerts ({inventoryData?.alerts?.lowStockCount || 0})</span>
                </div>
                <div className="flex flex-col gap-2">
                  {inventoryLoading ? (
                    <p className="text-[14px] text-[#85969F]">Loading...</p>
                  ) : (inventoryData?.lowStockItems || []).length === 0 ? (
                    <p className="text-[14px] text-[#85969F]">No low stock alerts</p>
                  ) : (
                    (inventoryData?.lowStockItems || []).map((item: any, i: number) => (
                      <div key={i} className="flex items-center justify-between py-1">
                        <span className="text-[14px] text-[#1D2D39]">{item.name}</span>
                        <span className="text-[14px] text-[#E11D48] font-medium">{item.remaining} Left</span>
                      </div>
                    ))
                  )}
                </div>
              </div>
              <Link
                href="/inventory"
                className="block w-full py-2 border border-[#E2E8F0] rounded-[6px] text-[13px] text-[#1D2D39] font-medium hover:bg-[#F8FAFC] transition-colors text-center mt-3"
              >
                View More
              </Link>
            </div>
          </div>
        </>
      ) : (
        <SectionSkeleton />
      )}
    </div>
  );
};

export default AdminAnalytics;
