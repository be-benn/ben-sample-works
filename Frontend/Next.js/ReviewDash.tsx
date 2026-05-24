"use client";
import React, { useState, useRef, useEffect } from "react";
import {
  Modal,
  ModalContent,
  ModalHeader,
  ModalBody,
  useDisclosure,
} from "@heroui/react";
import Image from "next/image";
import { useRouter, useSearchParams, usePathname } from "next/navigation";
import { FiSearch } from "react-icons/fi";
import dynamic from "next/dynamic";
const Chart = dynamic(() => import("react-apexcharts"), { ssr: false });
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import BranchFilter from "./BranchFilter";
import ReviewFilter from "./ReviewFilter";
import ReviewExport from "./ReviewExport";
import ReviewTable from "./ReviewTable";
import { useCrud } from "@/APIs/ReactQuery";
import DateFilter from "@/components/Common/DateFilter/DateFilter";
import {
  DateRangeKey,
  getDateRange,
} from "@/components/Common/DateAndTime/ConvertTimeAmPm";
import useToast from "@/components/Common/Toast/Toast";
import {
  getReviewDashboard,
  getReviewImpactStats,
  deleteReview,
  updateReviewStatus,
  getReviewBranches,
  updateReview,
} from "@/APIs/services/reviewService";
import { useAuth } from "@/app/context/AuthContext";
import AlertModal from "@/components/Common/AlertModal";
interface Review {
  _id: string;
  date: string;
  patientName: string;
  patientPhone: string;
  rating: string;
  reviewText: string;
  reviewImage: string | null;
  status: string;
  resolutionStatus: string;
}

const ReviewDash = () => {
  const { userData } = useAuth();
  const router = useRouter();
  const clinicId = userData?.user?.isPrimary?.clinicId?._id || userData?.user?.isPrimary?.clinicId;
  const userBranchId = userData?.user?.isPrimary?._id || userData?.user?.isPrimary;
  const { showToast } = useToast();
  const searchParams = useSearchParams();
  const pathname = usePathname();

  // Initialize filters from URL
  const [selectedFilter, setSelectedFilter] = useState<string>(
    searchParams.get("filter") || DateRangeKey.ThisMonth,
  );
  const [dateRange, setDateRange] = useState<{
    start: string;
    end: string;
  } | null>(
    searchParams.get("start") && searchParams.get("end")
      ? { start: searchParams.get("start")!, end: searchParams.get("end")! }
      : getDateRange((searchParams.get("filter") as DateRangeKey) || DateRangeKey.ThisMonth)
  );
  const [selectedBranch, setSelectedBranch] = useState<string>(
    searchParams.get("branchId") || "all"
  );
  const [filterStatus, setFilterStatus] = useState(
    searchParams.get("resolutionStatus") || ""
  );

  // Function to update URL with latest filters
  const updateUrl = (params: { filter?: string; branchId?: string; start?: string; end?: string; resolutionStatus?: string }) => {
    const newParams = new URLSearchParams(searchParams.toString());
    if (params.filter) newParams.set("filter", params.filter);
    if (params.branchId) newParams.set("branchId", params.branchId);
    if (params.start) newParams.set("start", params.start);
    if (params.end) newParams.set("end", params.end);
    if (params.resolutionStatus !== undefined) {
      if (params.resolutionStatus) newParams.set("resolutionStatus", params.resolutionStatus);
      else newParams.delete("resolutionStatus");
    }
    
    router.replace(`${pathname}?${newParams.toString()}`);
  };

  useEffect(() => {
    if (userBranchId && selectedBranch === "all" && !searchParams.get("branchId")) {
      setSelectedBranch(userBranchId);
      updateUrl({ branchId: userBranchId });
    }
  }, [userBranchId]);

  // Sync state from URL (e.g. when hitting Back button)
  useEffect(() => {
    const filter = searchParams.get("filter");
    if (filter && filter !== selectedFilter) {
      setSelectedFilter(filter);
    }
    
    const branchId = searchParams.get("branchId");
    if (branchId && branchId !== selectedBranch) {
      setSelectedBranch(branchId);
    }
    
    const start = searchParams.get("start");
    const end = searchParams.get("end");
    if (start && end && (start !== dateRange?.start || end !== dateRange?.end)) {
      setDateRange({ start, end });
    }

    const resolutionStatus = searchParams.get("resolutionStatus");
    if (resolutionStatus !== null && resolutionStatus !== filterStatus) {
      setFilterStatus(resolutionStatus);
    } else if (resolutionStatus === null && filterStatus !== "") {
      setFilterStatus("");
    }
  }, [searchParams]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const { isOpen, onOpen, onClose } = useDisclosure();
  const { 
    isOpen: isRatingModalOpen, 
    onOpen: onRatingModalOpen, 
    onOpenChange: onRatingModalOpenChange 
  } = useDisclosure();
  const {
    isOpen: isAlertOpen,
    onOpen: onAlertOpen,
    onOpenChange: onAlertOpenChange,
  } = useDisclosure();
  const [selectedImage, setSelectedImage] = useState<string | null>(null);
  const [itemToDelete, setItemToDelete] = useState<string | null>(null);
  const [editingReview, setEditingReview] = useState<Review | null>(null);

  // Toggle states
  const [sendGoogleReviews, setSendGoogleReviews] = useState(false);
  const [sendMultipleRequests, setSendMultipleRequests] = useState(false);

  // Bad Review Alert states
  const [badReviewAlertNumber, setBadReviewAlertNumber] = useState("");
  const [originalAlertNumber, setOriginalAlertNumber] = useState("");
  const [isEditingAlertNumber, setIsEditingAlertNumber] = useState(false);
  const [sendBadReviewAlert, setSendBadReviewAlert] = useState(false);
  const [selectedTeamMember, setSelectedTeamMember] = useState<Set<string>>(new Set());

  // Pagination state
  const [page, setPage] = useState(1);
  const rowsPerPage = 10;
  // const totalItems = 0; // This will come from API later

  // Search and filter states
  const [isSearchExpanded, setIsSearchExpanded] = useState(false);
  const [searchInputValue, setSearchInputValue] = useState("");
  const [searchTermReview, setSearchTermReview] = useState("");
  const reviewSearchInputRef = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();
  const refetchAll = () => {
    queryClient.invalidateQueries({ queryKey: ["reviewDashboard"] });
    queryClient.invalidateQueries({ queryKey: ["reviewImpactStats"] });
    refetchNotificationSettings();
    refetchCommonSettings();
  };

  // 1. Notification Settings API (for googleReviewCollection)
  const {
    data: NotificationSettingsData,
    isLoading: settingsIsLoading,
    refetch: refetchNotificationSettings,
  } = useCrud(`notifications/settings/${clinicId}`, false);

  const { updateMutation: updateNotificationSettings } = useCrud(`notifications/settings`, true);

  // Sync googleReviewCollection state
  useEffect(() => {
    if (NotificationSettingsData?.notifications) {
      const googleReviewSetting = NotificationSettingsData.notifications.find(
        (n: any) => n.key === "googleReviewCollection"
      );
      if (googleReviewSetting) {
        setSendGoogleReviews(googleReviewSetting.enabled);
      }
    }
  }, [NotificationSettingsData]);

  const handleGoogleReviewToggle = (currentValue: boolean) => {
    const newValue = !currentValue;
    setSendGoogleReviews(newValue); // Optimistic update
    updateNotificationSettings.mutate(
      {
        id: clinicId,
        updatedItem: {
          googleReviewCollection: newValue,
        },
      },
      {
        onSuccess: () => {
          refetchNotificationSettings();
        },
        onError: () => {
          setSendGoogleReviews(currentValue); // Revert on error
          showToast("error", "Failed to update settings");
        },
      }
    );
  };

  // 2. Branch settings API (Common Settings for other toggles)
  const {
    data: commonSettingsData,
    refetch: refetchCommonSettings,
  } = useCrud(`branches/common-settings/${selectedBranch}`, !selectedBranch || selectedBranch === "all");

  const { updateMutation: updateCommonSettings } = useCrud(
    `branches/common-settings`,
    true,
  );
  
  // 3. Team API (for alert recipient selection) — filtered by selected branch
  const branchIdForTeam = selectedBranch !== "all" ? selectedBranch : undefined;
  const {
    data: teamData,
    isLoading: teamIsLoading,
  } = useCrud(
    `team`,
    false,
    true,
    false,
    branchIdForTeam ? { branchId: branchIdForTeam } : undefined,
  );

  useEffect(() => {
    if (commonSettingsData) {
      setSendMultipleRequests(commonSettingsData.sentMultipleReviewRequest ?? false);
      setSendBadReviewAlert(commonSettingsData.alertAdminForBadReview ?? false);
      const phones = commonSettingsData.alertAdminPhone || [];
      const primaryPhone = phones.length > 0 ? phones[0] : "";
      setBadReviewAlertNumber(primaryPhone);
      setOriginalAlertNumber(primaryPhone);
      
      // Sync selected team members based on phone numbers
      if (phones.length > 0 && teamData) {
        const teamArray = Array.isArray(teamData) ? teamData : (teamData.data || []);
        const selectedIds = new Set<string>();
        phones.forEach((phone: string) => {
          const member = teamArray.find((m: any) => m.mobileNumber === phone);
          if (member) {
            selectedIds.add(member._id);
          }
        });
        setSelectedTeamMember(selectedIds);
      }
    }
  }, [commonSettingsData, teamData]);

  const handleCommonSettingsToggle = (key: string, currentValue: boolean, setter: (val: boolean) => void) => {
    const newValue = !currentValue;
    setter(newValue); // Optimistic update
    updateCommonSettings.mutate(
      {
        id: selectedBranch === "all" ? userBranchId : selectedBranch,
        updatedItem: {
          [key]: newValue,
        },
      },
      {
        onSuccess: () => {
          refetchCommonSettings();
        },
        onError: () => {
          setter(currentValue); // Revert on error
          showToast("error", "Failed to update settings");
        },
      }
    );
  };

  const handleSaveAlertNumber = () => {
    // Find all selected team members' phones
    const teamArray = Array.isArray(teamData) ? teamData : (teamData.data || []);
    const phonesToSave = Array.from(selectedTeamMember).map(id => {
      const member = teamArray.find((m: any) => m._id === id);
      return member ? member.mobileNumber : null;
    }).filter(Boolean) as string[];

    updateCommonSettings.mutate(
      {
        id: selectedBranch === "all" ? userBranchId : selectedBranch,
        updatedItem: {
          alertAdminPhone: phonesToSave,
        },
      },
      {
        onSuccess: () => {
          setOriginalAlertNumber(phonesToSave.join(", "));
          setIsEditingAlertNumber(false);
          refetchCommonSettings();
        },
        onError: () => {
          showToast("error", "Failed to update alert number");
        },
      }
    );
  };

  const { data: dashboardData, isLoading } = useQuery({
    queryKey: ["reviewDashboard", selectedBranch, clinicId, dateRange, filterStatus],
    queryFn: () =>
      getReviewDashboard({
        branchId: selectedBranch === "this" ? userBranchId : (selectedBranch !== "all" ? selectedBranch : undefined),
        clinicId: clinicId,
        start: dateRange?.start || "",
        end: dateRange?.end || "",
        resolutionStatus: filterStatus || undefined,
      }),
    enabled: !!clinicId && !!dateRange,
  });

  const { data: impactStats } = useQuery({
    queryKey: ["reviewImpactStats", selectedBranch, clinicId, dateRange],
    queryFn: () =>
      getReviewImpactStats({
        branchId: selectedBranch === "this" ? userBranchId : (selectedBranch !== "all" ? selectedBranch : undefined),
        clinicId: clinicId,
        start: dateRange?.start || "",
        end: dateRange?.end || "",
      }),
    enabled: !!clinicId && !!dateRange,
  });

  const { data: branchesData } = useQuery({
    queryKey: ["reviewBranches", clinicId],
    queryFn: () => getReviewBranches(clinicId),
    enabled: !!clinicId,
  });

  useEffect(() => {
    if (dashboardData?.reviews) {
      const mappedReviews = dashboardData.reviews.map((review) => ({
        _id: review._id,
        date: review.createdAt,
        patientName: review.patientName || review.patientId?.patientName || "N/A",
        patientPhone: review.patientPhone || review.patientId?.phone || "",
        rating: review.rating || " ",
        reviewText: review.feedback || "",
        reviewImage: null,
        status: review.reviewStatus || review.status,
        resolutionStatus: review.resolutionStatus,
      }));
      setReviews(mappedReviews);
    }
  }, [dashboardData]);

  const handleFilterChange = (
    filter: string,
    customRange?: { start: string; end: string },
  ) => {
    setSelectedFilter(filter);
    if (filter === "custom" && customRange) {
      setDateRange(customRange);
      updateUrl({ filter, ...customRange });
    } else {
      const range = getDateRange(filter as DateRangeKey);
      setDateRange(range);
      if (range) {
        updateUrl({ filter, start: range.start, end: range.end });
      } else {
        updateUrl({ filter });
      }
    }
  };

  const deleteMutation = useMutation({
    mutationFn: deleteReview,
    onSuccess: () => {
      showToast("success", "Review deleted successfully");
      refetchAll();
    },
    onError: () => {
      showToast("error", "Failed to delete review");
    },
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: string }) =>
      updateReviewStatus(id, status),
    onSuccess: () => {
      showToast("success", "Status updated successfully");
      refetchAll();
    },
    onError: () => {
      showToast("error", "Failed to update status");
    },
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, data }: { id: string; data: Partial<Review> }) =>
      updateReview(id, data),
    onSuccess: () => {
      showToast("success", "Review updated successfully");
      refetchAll();
      setEditingReview(null);
    },
    onError: () => {
      showToast("error", "Failed to update review");
    },
  });

  const handleStatusChange = (reviewId: string, newStatus: string) => {
    statusMutation.mutate({ id: reviewId, status: newStatus });
  };

  const handleUpdateRating = (reviewId: string, rating: string) => {
    updateMutation.mutate({ id: reviewId, data: { rating } });
  };

  const handleSaveReviewEdit = () => {
    if (editingReview) {
      updateMutation.mutate({
        id: editingReview._id,
        data: { feedback: editingReview.reviewText } as any, // map to feedback
      });
    }
  };

  const handlePhoneCall = (phoneNumber: string) => {
    window.location.href = `tel:${phoneNumber}`;
  };

  const handleViewImage = (imageUrl: string) => {
    setSelectedImage(imageUrl);
    onOpen();
  };

  const handleWhatsApp = (phoneNumber: string) => {
    window.open(`https://wa.me/${phoneNumber}`, "_blank");
  };

  const confirmDelete = () => {
    if (itemToDelete) {
      deleteMutation.mutate(itemToDelete);
      setItemToDelete(null);
    }
  };

  const handleDelete = (reviewId: string) => {
    setItemToDelete(reviewId);
    onAlertOpen();
  };

  const handleExport = () => {
    showToast("info", "This feature will be available soon", "Coming Soon");
  };

  const handleReviewSearch = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const value = e.target.value;

    setSearchInputValue(value);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") {
      setSearchTermReview(searchInputValue);
    }
  };

  const handleBranchChange = (branch: string) => {
    setSelectedBranch(branch);
    setSelectedTeamMember(new Set());
    setIsEditingAlertNumber(false);
    setPage(1); // Reset to first page when branch changes
    updateUrl({ branchId: branch });
  };

  const handlePageChange = (newPage: number) => {
    setPage(newPage);
    // TODO: API call to fetch reviews for the new page
    console.log("Page changed to:", newPage);
  };
  const filteredReviews = reviews.filter((review) => {
    const matchesSearch =
      review.patientName.toLowerCase().includes(searchInputValue.toLowerCase()) ||
      review.reviewText.toLowerCase().includes(searchInputValue.toLowerCase());
    const matchesStatus = filterStatus
      ? review.resolutionStatus === filterStatus
      : true;

    return matchesSearch && matchesStatus;
  });

  // Calculate percentages
  const totalReviews =
    (dashboardData?.stats?.Excellent || 0) +
    (dashboardData?.stats?.Good || 0) +
    (dashboardData?.stats?.Bad || 0);

  const getPercentage = (count: number) => {
    if (totalReviews === 0) return 0;
    return Math.round((count / totalReviews) * 100);
  };

  return (
    <div className="flex flex-col gap-5 md:gap-7">
      {/* Header with Filters */}
      <div className="flex flex-col gap-3 md:gap-5 lg:flex-row lg:items-center lg:w-full lg:justify-between">
        <div className="flex flex-col gap-1">
          <h4 className="font-raleway font-semibold text-[24px] leading-[100%] tracking-[0%] text-[#322A2A] capitalize">
          Reviews
          </h4>
        </div>
        <div className="flex gap-3 items-center">
          <DateFilter
            selectedFilter={selectedFilter}
            onFilterChange={handleFilterChange}
          />
          <BranchFilter
            selectedBranch={selectedBranch}
            branches={branchesData || []}
            onBranchChange={handleBranchChange}
          />
        </div>
      </div>

      {/* Review Statistics Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
        {/* Excellent Card */}
        <div className="p-5 md:p-6 bg-white rounded-[12px] flex items-center gap-4 hover:shadow-[0_0_26px_0px_rgba(0,0,0,0.1)] transform transition-all duration-300">
          <div className="w-16 h-16 rounded-full bg-[#E5FFE5] flex items-center justify-center">
            <Image
              alt="Excellent"
              height={40}
              src="/excellent-emoji.svg"
              width={40}
            />
          </div>
          <div className="flex-1">
            <p className="font-medium text-[14px] leading-[100%] text-[#6B7280] mb-1">
              Excellent
            </p>
            <div className="flex items-baseline gap-2">
              <p className="font-semibold text-[24px] leading-[100%] text-[#1D2D39]">
                {getPercentage(dashboardData?.stats?.Excellent || 0)}% 
              </p>
            </div>
            <p className="font-medium text-[14px] leading-[100%] text-[#6B7280] mt-1">
              {dashboardData?.stats?.Excellent || 0} Reviews
            </p>
          </div>
        </div>

        {/* Good Card */}
        <div className="p-5 md:p-6 bg-white rounded-[12px] flex items-center gap-4 hover:shadow-[0_0_26px_0px_rgba(0,0,0,0.1)] transform transition-all duration-300">
          <div className="w-16 h-16 rounded-full bg-[#FFF9E5] flex items-center justify-center">
            <Image alt="Good" height={40} src="/good-emoji.svg" width={40} />
          </div>
          <div className="flex-1">
            <p className="font-medium text-[14px] leading-[100%] text-[#6B7280] mb-1">
              Good
            </p>
            <div className="flex items-baseline gap-2">
              <p className="font-semibold text-[24px] leading-[100%] text-[#1D2D39]">
                {getPercentage(dashboardData?.stats?.Good || 0)}%
              </p>
            </div>
            <p className="font-medium text-[14px] leading-[100%] text-[#6B7280] mt-1">
              {dashboardData?.stats?.Good || 0} Reviews
            </p>
          </div>
        </div>

        {/* Bad Card */}
        <div className="p-5 md:p-6 bg-white rounded-[12px] flex items-center gap-4 hover:shadow-[0_0_26px_0px_rgba(0,0,0,0.1)] transform transition-all duration-300">
          <div className="w-16 h-16 rounded-full bg-[#FFE5E5] flex items-center justify-center">
            <Image alt="Bad" height={40} src="/frown-emoji.svg" width={40} />
          </div>
          <div className="flex-1">
            <p className="font-medium text-[14px] leading-[100%] text-[#6B7280] mb-1">
              Bad
            </p>
            <div className="flex items-baseline gap-2">
              <p className="font-semibold text-[24px] leading-[100%] text-[#1D2D39]">
                {getPercentage(dashboardData?.stats?.Bad || 0)}%
              </p>
            </div>
            <p className="font-medium text-[14px] leading-[100%] text-[#6B7280] mt-1">
              {dashboardData?.stats?.Bad || 0} Reviews
            </p>
          </div>
        </div>
      </div>

      {/* Review Impact Section */}
      <div className="p-5 md:p-6 bg-white rounded-[12px]">
        <h5 className="font-semibold text-[18px] leading-[100%] text-[#1D2D39] mb-5">
          Review Impact
        </h5>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Left Side - Metrics */}
          <div className="grid grid-cols-2 gap-4">
            {/* Messages Sent */}
            <div className="p-4 bg-[#F7F9FC] rounded-lg flex items-center justify-between transition-shadow duration-300 hover:shadow-md">
              <div className="flex items-center gap-3">
                <div className="w-14 h-14 rounded-full bg-[#E5F0FF] flex items-center justify-center">
                  <Image
                    alt="Messages Sent"
                    height={32}
                    src="/msg-sent-icon.svg"
                    width={32}
                  />
                </div>
                <div>
                  <p className="font-medium text-[14px] leading-[100%] text-[#6B7280]">
                    Messages Sent
                  </p>
                  <p className="font-semibold text-[22px] leading-[100%] text-[#1D2D39] mt-1">
                    {(impactStats?.messegesSent || 0).toLocaleString()}
                  </p>
                </div>
              </div>
              <button 
                onClick={() => {
                  const params = new URLSearchParams();
                  params.set("clinicId", clinicId);
                  if (selectedBranch !== "all") params.set("branchId", selectedBranch);
                  if (dateRange?.start) params.set("start", dateRange.start);
                  if (dateRange?.end) params.set("end", dateRange.end);
                  if (filterStatus) params.set("resolutionStatus", filterStatus);
                  router.push(`/review-dash/messages-sent?${params.toString()}`);
                }}
                className="text-[14px] font-medium text-[#00D299] underline underline-offset-2 hover:text-[#00b080]"
              >
                View All
              </button>
            </div>

            {/* Messages Read */}
            <div className="p-4 bg-[#F7F9FC] rounded-lg flex items-center justify-between transition-shadow duration-300 hover:shadow-md">
              <div className="flex items-center gap-3">
                <div className="w-14 h-14 rounded-full bg-[#FFE5F0] flex items-center justify-center">
                  <Image
                    alt="Messages Read"
                    height={32}
                    src="/msg-read-icon.svg"
                    width={32}
                  />
                </div>
                <div>
                  <p className="font-medium text-[14px] leading-[100%] text-[#6B7280]">
                    Messages Read
                  </p>
                  <p className="font-semibold text-[22px] leading-[100%] text-[#1D2D39] mt-1">
                    {impactStats?.messegesRead || 0}
                  </p>
                  <p className="font-medium text-[14px] leading-[100%] text-[#6B7280] mt-1">
                    {impactStats?.messegesReadRate || 0}% Read Rate
                  </p>
                </div>
              </div>
              <button 
                onClick={() => {
                  const params = new URLSearchParams();
                  params.set("clinicId", clinicId);
                  if (selectedBranch !== "all") params.set("branchId", selectedBranch);
                  if (dateRange?.start) params.set("start", dateRange.start);
                  if (dateRange?.end) params.set("end", dateRange.end);
                  if (filterStatus) params.set("resolutionStatus", filterStatus);
                  router.push(`/review-dash/messages-read?${params.toString()}`);
                }}
                className="text-[14px] font-medium text-[#00D299] underline underline-offset-2 hover:text-[#00b080]"
              >
                View All
              </button>
            </div>

            {/* Conversations */}
            <div className="p-4 bg-[#F7F9FC] rounded-lg flex items-center justify-between transition-shadow duration-300 hover:shadow-md">
              <div className="flex items-center gap-3">
                <div className="w-14 h-14 rounded-full bg-[#FFE5E5] flex items-center justify-center">
                  <Image
                    alt="Conversations"
                    height={32}
                    src="/conversation-icon.svg"
                    width={32}
                  />
                </div>
                <div>
                  <p className="font-medium text-[14px] leading-[100%] text-[#6B7280]">
                    Conversations
                  </p>
                  <p className="font-semibold text-[22px] leading-[100%] text-[#1D2D39] mt-1">
                    {impactStats?.conversations || 0}
                  </p>
                </div>
              </div>
              <button 
                onClick={() => {
                  const params = new URLSearchParams();
                  params.set("clinicId", clinicId);
                  if (selectedBranch !== "all") params.set("branchId", selectedBranch);
                  if (dateRange?.start) params.set("start", dateRange.start);
                  if (dateRange?.end) params.set("end", dateRange.end);
                  if (filterStatus) params.set("resolutionStatus", filterStatus);
                  router.push(`/review-dash/conversations?${params.toString()}`);
                }}
                className="text-[14px] font-medium text-[#00D299] underline underline-offset-2 hover:text-[#00b080]"
              >
                View All
              </button>
            </div>

            {/* Average Rating */}
            <div className="p-4 bg-[#F7F9FC] rounded-lg flex items-center justify-between transition-shadow duration-300 hover:shadow-md">
              <div className="flex items-center gap-3">
                <div className="w-14 h-14 rounded-full bg-[#FFF9E5] flex items-center justify-center">
                  <Image
                    alt="Average Rating"
                    height={32}
                    src="/star-icon.svg"
                    width={32}
                  />
                </div>
                <div>
                  <p className="font-medium text-[14px] leading-[100%] text-[#6B7280]">
                    Average Rating
                  </p>
                  <div className="font-semibold text-[22px] leading-[100%] text-[#1D2D39] mt-1 flex items-center gap-1.5">
                    <Image
                      alt="Star"
                      height={24}
                      src="/rating-star.svg"
                      width={24}
                    />
                    {impactStats?.averageRating || 0}
                  </div>
                  <p className="font-medium text-[14px] leading-[100%] text-[#6B7280] mt-1.5">
                    ({totalReviews} reviews)
                  </p>
                </div>
              </div>
              <button 
                onClick={onRatingModalOpen}
                className="text-[14px] font-medium text-[#00D299] underline underline-offset-2 hover:text-[#00b080]"
              >
                View All
              </button>
            </div>
          </div>

          {/* Right Side - Impact & Settings */}
          <div className="flex flex-col xl:flex-row gap-6">
            {/* Impact Summary */}
            <div
              className="relative flex flex-col items-start p-[20px_20px_15px] gap-[12px] bg-white rounded-[12px] overflow-hidden flex-1"
              style={{
                border: "1px solid #F7F2F2",
                boxShadow: "0px 4px 24px rgba(0, 0, 0, 0.04)",
              }}
            >
              {/* Background blur effect */}
              <div
                className="absolute w-full h-full pointer-events-none opacity-20"
                style={{
                  left: "-18px",
                  top: "-104.97px",
                  width: "633px",
                  height: "395px",
                  filter: "blur(57px)",
                  zIndex: 0,
                }}
              >
                <div
                  className="absolute"
                  style={{
                    width: "233.14px",
                    height: "329.95px",
                    left: "39.46px",
                    top: "70.66px",
                    background: "#9BE3E5",
                    filter: "blur(43.7792px)",
                  }}
                />
                <div
                  className="absolute"
                  style={{
                    width: "233.14px",
                    height: "329.95px",
                    left: "170.12px",
                    top: "0px",
                    background: "#CCFA7F",
                    filter: "blur(57.9933px)",
                  }}
                />
                <div
                  className="absolute"
                  style={{
                    width: "233.14px",
                    height: "329.95px",
                    left: "241.85px",
                    top: "80.12px",
                    background: "rgba(160, 254, 122, 0.4)",
                    filter: "blur(57.9933px)",
                  }}
                />
                <div
                  className="absolute"
                  style={{
                    width: "143.99px",
                    height: "203.77px",
                    left: "0px",
                    top: "63.09px",
                    background: "#A0FE7A",
                    filter: "blur(57.9933px)",
                  }}
                />
              </div>

              {/* Content */}
              <div className="relative z-10 flex flex-col justify-start items-start w-full gap-0">
                {/* Title */}
                <div className="flex flex-col items-start gap-1">
                  <h6 className="font-raleway font-semibold text-[18px] leading-[22px] text-[#322A2A] capitalize">
                    Impacts from review requests
                  </h6>
                  <p className="font-normal text-[12px] leading-[15px] text-[#1D2D39] capitalize">
                    Review requests brought in
                  </p>
                </div>

                {/* Metrics box */}
                <div
                  className="flex flex-col justify-center items-start p-3 gap-[4px] rounded-[12px] w-full"
                  style={{
                    background:
                      "linear-gradient(270.74deg, rgba(255, 255, 255, 0.5) 0.78%, rgba(255, 255, 255, 0.5) 99.22%)",
                  }}
                >
                  <div className="px-2 py-[2px] bg-[#375268] text-white text-[10px] font-bold rounded-[6px] mb-1">
                    COMING SOON
                  </div>
                  <div className="flex flex-row items-center gap-[6px] whitespace-nowrap">
                    <span className="font-semibold text-[16px] leading-[140%] text-[#5C9837]">
                      {0} patients
                    </span>
                    <span className="font-normal text-[16px] leading-[140%] text-[#1D2D39]">
                      &
                    </span>
                    <span className="font-semibold text-[16px] leading-[140%] text-[#5C9837] whitespace-nowrap">
                      ₹ {0} revenue
                    </span>
                  </div>
                </div>
              </div>

              {/* Bottom text */}
              <div
                className="relative z-10 w-full rounded-t-lg flex items-center justify-center mt-auto"
                style={{
                  background: "rgba(255, 255, 255, 0.7)",
                  height: "32px",
                }}
              >
                <p className="font-normal text-[12px] leading-[16px] text-[#375268] italic text-center">
                  0% more revenue compare to last year😎
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Bad Reviews Table */}
      <div className="p-2.5 md:p-4 xl:p-5 bg-white rounded-[12px] flex flex-col gap-5">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex items-center gap-6">
            <h5 className="font-semibold text-[18px] leading-[100%] text-[#1D2D39]">
              Patient Reviews ({filteredReviews.length})
            </h5>
          </div>
          <div className="flex gap-3 items-center">
            <div
              className={`relative flex items-center h-[44px] rounded-[8px] transition-all duration-300 ease-in-out overflow-hidden border ${
                isSearchExpanded
                  ? "w-[250px] md:w-[410px] bg-white border-[#C8CDD9]"
                  : "w-[122px] bg-white border-[#C8CDD9] hover:bg-gray-50 cursor-pointer"
              }`}
              onClick={() => {
                if (!isSearchExpanded) {
                  setIsSearchExpanded(true);
                  setTimeout(() => reviewSearchInputRef.current?.focus(), 100);
                }
              }}
            >
              <div
                className={`flex items-center gap-[14px] px-[14px] w-full ${isSearchExpanded ? "py-[12px]" : "py-[10px]"}`}
              >
                <FiSearch className="text-[22px] text-[#85969F] flex-shrink-0" />
                {isSearchExpanded ? (
                  <input
                    ref={reviewSearchInputRef}
                    className="w-full font-medium text-[15px] text-[#375268] placeholder:text-[#85969F] leading-[17.5px] bg-transparent focus:outline-none"
                    placeholder="Search Review (Patient Name/Phone)"
                    type="text"
                    value={searchInputValue}
                    onBlur={(e) => {
                      if (!e.target.value) {
                        setIsSearchExpanded(false);
                      }
                    }}
                    onChange={handleReviewSearch}
                    onKeyDown={handleKeyDown}
                  />
                ) : (
                  <span className="font-medium text-[16px] leading-[19px] text-[#85969F] whitespace-nowrap">
                    Search
                  </span>
                )}
              </div>
            </div>
            <ReviewFilter
              initialFilters={{ status: filterStatus }}
              onApply={({ status }) => {
                setFilterStatus(status);
                updateUrl({ resolutionStatus: status });
              }}
              onClear={() => {
                setFilterStatus("");
                updateUrl({ resolutionStatus: "" });
              }}
            />
            <ReviewExport
              onExportCSV={handleExport}
              onExportPDF={handleExport}
            />
            <DateFilter
              selectedFilter={selectedFilter}
              onFilterChange={handleFilterChange}
            />
          </div>
        </div>
        {isLoading ? (
          <div className="flex justify-center p-10">Loading...</div>
        ) : (
          <ReviewTable
            currentPage={page}
            reviews={filteredReviews}
            totalItems={filteredReviews.length} // Temporary until we have pagination API
            onDelete={handleDelete}
            onPageChange={handlePageChange}
            onPhoneCall={handlePhoneCall}
            onStatusChange={handleStatusChange}
            onRatingChange={handleUpdateRating}
            onEditReview={(review) => setEditingReview(review)}
            onViewImage={handleViewImage}
            onWhatsApp={handleWhatsApp}
          />
        )}
      </div>

      {/* Image Modal */}
      <Modal
        className="max-w-fit max-h-fit m-auto"
        isOpen={isOpen}
        size="2xl"
        onClose={onClose}
      >
        <ModalContent>
          <ModalHeader className="flex flex-col gap-1">
            <h3 className="font-semibold text-[18px] text-[#1D2D39]">
              Review Image
            </h3>
          </ModalHeader>
          <ModalBody className="pb-6">
            {selectedImage && (
              <div className="flex items-center justify-center">
                <img
                  alt="Review"
                  className="min-w-[500px] min-h-[600px] max-w-full max-h-[800px] object-contain rounded-lg"
                  src={selectedImage}
                />
              </div>
            )}
          </ModalBody>
        </ModalContent>
      </Modal>
      {/* Alert Modal for Deletion Confirmation */}
      <AlertModal
        content="Are you sure you want to delete this review? This action cannot be undone."
        isAlertOpen={isAlertOpen}
        onAlertOpen={onAlertOpen}
        onAlertOpenChange={onAlertOpenChange}
        onConfirm={confirmDelete}
        title="Confirm Deletion"
        type="Danger"
      />

      {/* Edit Review Modal */}
      <Modal isOpen={!!editingReview} onClose={() => setEditingReview(null)}>
        <ModalContent>
          <ModalHeader className="font-semibold text-[18px] text-[#1D2D39]">Edit Patient Review</ModalHeader>
          <ModalBody className="pb-6">
            <textarea
              className="w-full border border-gray-300 rounded-[8px] p-3 text-sm focus:outline-none focus:border-[#00D299]"
              rows={5}
              value={editingReview?.reviewText || ""}
              onChange={(e) =>
                setEditingReview((prev) => (prev ? { ...prev, reviewText: e.target.value } : null))
              }
              placeholder="Enter review feedback..."
            />
            <div className="flex justify-end gap-3 mt-4">
              <button
                className="px-4 py-2 font-medium text-sm border border-gray-300 rounded-[8px] text-[#1D2D39] hover:bg-gray-50"
                onClick={() => setEditingReview(null)}
              >
                Cancel
              </button>
              <button
                className="px-4 py-2 font-medium text-sm bg-[#00D299] text-white rounded-[8px] hover:opacity-90"
                onClick={handleSaveReviewEdit}
              >
                Save
              </button>
            </div>
          </ModalBody>
        </ModalContent>
      </Modal>

      <Modal 
        isOpen={isRatingModalOpen} 
        onOpenChange={onRatingModalOpenChange}
        size="md"
        classNames={{
          backdrop: "bg-[#1D2D39]/50 backdrop-blur-sm",
          base: "border-[#E4E7EA] bg-white",
          header: "border-b-[#E4E7EA]",
          footer: "border-t-[#E4E7EA]",
          closeButton: "hover:bg-gray-100 active:bg-gray-200 mt-2 mr-2",
        }}
        motionProps={{
          variants: {
            enter: {
              y: 0,
              opacity: 1,
              transition: {
                duration: 0.3,
                ease: "easeOut",
              },
            },
            exit: {
              y: -20,
              opacity: 0,
              transition: {
                duration: 0.2,
                ease: "easeIn",
              },
            },
          }
        }}
      >
        <ModalContent>
          {(onClose) => (
            <>
              <ModalHeader className="flex flex-col gap-1 font-['Montserrat'] text-[20px] font-semibold text-[#1D2D39]">
                Average Rating Breakdown
              </ModalHeader>
              <ModalBody className="py-6">
                <div className="flex justify-center relative">
                  <Chart
                    options={{
                      chart: {
                        type: "donut",
                      },
                      labels: ["Excellent", "Good", "Bad"],
                      colors: ["#00D299", "#e6e327ff", "#FF5823"],
                      legend: {
                        position: "bottom",
                        fontFamily: "Montserrat",
                        fontSize: "14px",
                        fontWeight: 500,
                        markers: {
                          size: 6,
                        }
                      },
                      plotOptions: {
                        pie: {
                          donut: {
                            size: "75%",
                            labels: {
                              show: false,
                            }
                          }
                        }
                      },
                      dataLabels: {
                        enabled: false,
                      },
                      tooltip: {
                        enabled: true,
                        y: {
                          formatter: (val) => `${val} Reviews`
                        }
                      }
                    }}
                    series={[
                      dashboardData?.stats?.Excellent || 0,
                      dashboardData?.stats?.Good || 0,
                      dashboardData?.stats?.Bad || 0,
                    ]}
                    type="donut"
                    width="100%"
                    height={320}
                  />
                  <div className="absolute top-[41%] left-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col items-center pointer-events-none">
                    <p className="text-[#6B7280] text-[14px] font-medium font-['Montserrat']">Avg Rating</p>
                    <div className="flex items-center gap-1 mt-1">
                      <p className="text-[#1D2D39] text-[24px] font-bold font-['Montserrat']">
                        {impactStats?.averageRating || 0}
                      </p>
                      <Image
                        alt="Star"
                        height={20}
                        src="/rating-star.svg"
                        width={20}
                      />
                    </div>
                  </div>
                </div>
              </ModalBody>
            </>
          )}
        </ModalContent>
      </Modal>
    </div>
  );
};

export default ReviewDash;
