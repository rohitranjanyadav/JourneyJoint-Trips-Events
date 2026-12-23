// Client-only state for the itinerary tab. Itinerary data is the contract's `ItineraryDay`.
import type { ActivityPlace, ActivityType, ItineraryDay } from "@/contract"

export interface ItineraryState {
  // UI State
  isAddActivityOpen: boolean;
  loading: boolean;
  error: string | null;

  // The Main Data Array (Single State)
  timeline: ItineraryDay[];
  existingSections: string[];

  // Modal Form Data
  sectionTitle: string;
  customSection: string;
  sectionDate: Date | null;
  title: string;
  time: string;
  location: string;
  place: ActivityPlace | undefined;
  type: ActivityType;
  notes: string;

  // Actions
  openModal: () => void;
  closeModal: () => void;
  setLoading: (v: boolean) => void;
  setError: (v: string | null) => void;
  addActivity: (itinerary: ItineraryDay[], sections: string[]) => void;

  // Form Setters
  setSectionTitle: (v: string) => void;
  setCustomSection: (v: string) => void;
  setSectionDate: (v: Date | null) => void;
  setTitle: (v: string) => void;
  setTime: (v: string) => void;
  setLocation: (v: string) => void;
  setPlace: (v: ActivityPlace | undefined) => void;
  setType: (v: ActivityType) => void;
  setNotes: (v: string) => void;
  syncDayPlan: (v: ItineraryDay) => void;

  resetForm : () => void;
  addLocalSection: (v: string) => void
  removeActivityLocally: (id: string, aId: string) => void
}
