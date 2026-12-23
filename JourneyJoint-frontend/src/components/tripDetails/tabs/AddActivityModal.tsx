"use client";

import { format } from "date-fns";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";

import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";

import {
  Select,
  SelectTrigger,
  SelectContent,
  SelectItem,
  SelectValue,
} from "@/components/ui/select";

import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
} from "@/components/ui/popover";

import { CalendarIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { api, ApiError, errorMessage } from "@/services/api";
import { apiRoutes, type PlaceResult } from "@/contract";
import { useItineraryStore } from "@/store/useItineraryStore";
import { useItinerary } from "@/hooks/useItinerary";
import { Label } from "@/components/ui/label";
import { ACTIVITY_TYPES } from "@/contract";
import { isOneOf } from "@/lib/refs";
import toast from "react-hot-toast";


export default function AddActivityModal() {

  const sectionDate = useItineraryStore((state) => state.sectionDate);
  const sectionTitle = useItineraryStore((state) => state.sectionTitle);
  const customSection = useItineraryStore((state) => state.customSection);
  const title = useItineraryStore((state) => state.title);
  const time = useItineraryStore((state) => state.time);
  const location = useItineraryStore((state) => state.location);
  const place = useItineraryStore((state) => state.place);
  const type = useItineraryStore((state) => state.type);
  const notes = useItineraryStore((state) => state.notes);
  const isAddActivityOpen = useItineraryStore((state) => state.isAddActivityOpen);

  // Individual Setter Selectors
  const setTitle = useItineraryStore((state) => state.setTitle);
  const setLocation = useItineraryStore((state) => state.setLocation);
  const setPlace = useItineraryStore((state) => state.setPlace);
  const setCustomSection = useItineraryStore((state) => state.setCustomSection);
  const setNotes = useItineraryStore((state) => state.setNotes);
  const setSectionDate = useItineraryStore((state) => state.setSectionDate);
  const setSectionTitle = useItineraryStore((state) => state.setSectionTitle);
  const setType = useItineraryStore((state) => state.setType);
  const setTime = useItineraryStore((state) => state.setTime);
  const closeModal = useItineraryStore((state) => state.closeModal);
  const existingSections = useItineraryStore((state) => state.existingSections);

  const {createActivity} = useItinerary();
  const [results, setResults] = useState<PlaceResult[]>([]);
  const [searchState, setSearchState] = useState<"idle" | "loading" | "empty" | "quota">("idle");

  useEffect(() => {
    if (location.trim().length < 2 || place?.name === location) {
      return;
    }
    const timer = window.setTimeout(async () => {
      setSearchState("loading");
      try {
        const response = await api.call(apiRoutes.places.search, { query: { q: location } });
        setResults(response.data);
        setSearchState(response.data.length ? "idle" : "empty");
      } catch (error) {
        setResults([]);
        setSearchState(error instanceof ApiError && error.status === 429 ? "quota" : "empty");
      }
    }, 300);
    return () => window.clearTimeout(timer);
  }, [location, place?.name]);


  // The contract's activity types (this includes "Activity", the form's default).
  const activityTypes = ACTIVITY_TYPES;

  const submitActivity = async () => {
    if (!sectionDate) {
      toast.error("Choose a date for this activity.")
      return
    }

    try {
      await createActivity({
        section: sectionTitle === "NEW" ? customSection.trim() : sectionTitle,
        date: format(sectionDate, "yyyy-MM-dd"),
        title,
        time,
        location,
        place,
        type,
        notes,
      })
      closeModal()
    } catch (error) {
      console.error("Failed to add activity:", error)
      toast.error(errorMessage(error, "We couldn't add that activity."))
    }
  }

  return (
    <Dialog open={isAddActivityOpen} onOpenChange={closeModal}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Add Activity</DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {/* SECTION TITLE / CATEGORY */}
          <div className="space-y-4">
      <div className="space-y-2">
        <Label>Select Section (Category)</Label>
        <Select 
          value={sectionTitle} 
          onValueChange={(val) => {
            setSectionTitle(val);
            if (val !== "NEW") setCustomSection(""); // Reset custom if picking existing
          }}
        >
          <SelectTrigger>
            <SelectValue placeholder="Choose a section..." />
          </SelectTrigger>
          <SelectContent className="bg-white">
            {existingSections.map((sec) => (
              <SelectItem key={sec} value={sec}>
                {sec}
              </SelectItem>
            ))}
            <SelectItem value="NEW" className="text-purple-600 font-medium">
              + Create New Section
            </SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Show this only if user picks "Create New Section" */}
      {sectionTitle === "NEW" && (
        <div className="space-y-2 animate-in fade-in slide-in-from-top-1">
          <Label>New Section Name</Label>
          <Input 
            placeholder="e.g., Morning Sightseeing"
            value={customSection}
            onChange={(e) => setCustomSection(e.target.value)}
            className="rounded-xl"
          />
        </div>
      )}
    </div>

          {/* SECTION DATE */}
          <div className="space-y-1">
            <label className="text-sm font-medium">Section Date</label>
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" className="w-full justify-start">
                  <CalendarIcon className="mr-2 h-4 w-4" />
                  {sectionDate ? format(sectionDate, "PPP") : "Select date"}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0">
                <Calendar
                  mode="single"
                  selected={sectionDate ?? undefined}
                  onSelect={(date) => setSectionDate(date ?? null)}
                  className="bg-accent"
                />
              </PopoverContent>
            </Popover>
          </div>

          <div className="border-t pt-4"></div>

          {/* ACTIVITY DETAILS */}
          <div className="space-y-4">
            <div>
              <label className="text-sm font-medium">Activity Title</label>
              <Input placeholder="Activity Title" value={title} onChange={(e) => setTitle(e.target.value)} />
            </div>

            <div>
              <label className="text-sm font-medium">Activity Time</label>
              <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
            </div>

            <div>
              <label className="text-sm font-medium">Location</label>
              <Input
                placeholder="Location"
                value={location}
                onChange={(e) => {
                  setLocation(e.target.value);
                  setPlace(undefined);
                }}
              />
              {searchState === "loading" && <p className="mt-1 text-xs text-slate-500">Searching places…</p>}
              {searchState === "quota" && <p className="mt-1 text-xs text-slate-500">Place search is unavailable today. You can still enter a location manually.</p>}
              {searchState === "empty" && location.trim().length >= 2 && <p className="mt-1 text-xs text-slate-500">No places found. You can still use this location.</p>}
              {location.trim().length >= 2 && results.length > 0 && (
                <div className="mt-2 max-h-40 overflow-y-auto rounded-xl border bg-white p-1">
                  {results.map((result) => (
                    <button
                      className="block w-full rounded-lg px-3 py-2 text-left hover:bg-slate-50"
                      key={result.placeId}
                      onClick={() => {
                        setLocation(result.name ?? result.address ?? "");
                        setPlace({
                          placeId: result.placeId,
                          name: result.name,
                          address: result.address,
                          lat: result.lat,
                          lng: result.lng,
                          types: result.types,
                          photoRef: result.photoRef,
                        });
                        setResults([]);
                      }}
                      type="button"
                    >
                      <span className="block text-sm font-medium">{result.name ?? result.address}</span>
                      {result.address && <span className="block text-xs text-slate-500">{result.address}</span>}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div>
              <label className="text-sm font-medium">Activity Type</label>
              <Select
                value={type}
                onValueChange={(v) => {
                  if (isOneOf(ACTIVITY_TYPES, v)) setType(v)
                }}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Activity Type" />
                </SelectTrigger>
                <SelectContent className="bg-card border shadow-md">
                  {activityTypes.map((t) => (
                    <SelectItem key={t} value={t}>{t}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <label className="text-sm font-medium">Activity Description</label>
              <Textarea placeholder="Notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={closeModal}>Cancel</Button>
          <Button onClick={() => void submitActivity()}>Add Activity</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
