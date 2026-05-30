import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { CalendarIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { format } from "date-fns";

interface Props {
  /** ISO datetime-local string e.g. "2026-05-30T14:25" */
  value: string;
  onChange: (v: string) => void;
  className?: string;
}

function toLocalIso(date: Date, time: string): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}T${time}`;
}

export function DateTimePickerField({ value, onChange, className }: Props) {
  const [open, setOpen] = useState(false);
  const date = value ? new Date(value) : undefined;
  const time = value ? value.slice(11, 16) : "09:30";

  return (
    <div className={cn("flex gap-2", className)}>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            type="button"
            variant="outline"
            className="flex-1 justify-start border-border/60 bg-background/60 font-mono text-xs"
          >
            <CalendarIcon className="mr-2 h-4 w-4 text-primary" />
            {date ? format(date, "PPP") : "Pick a date"}
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="w-auto rounded-md border-primary/30 bg-[#0B0B0F] p-0 shadow-[0_0_30px_rgba(0,255,102,0.1)]"
        >
          <Calendar
            mode="single"
            selected={date}
            onSelect={(d) => {
              if (d) onChange(toLocalIso(d, time));
              setOpen(false);
            }}
            initialFocus
            className="pointer-events-auto p-3"
          />
        </PopoverContent>
      </Popover>
      <input
        type="time"
        value={time}
        onChange={(e) => onChange(date ? toLocalIso(date, e.target.value) : `${new Date().toISOString().slice(0,10)}T${e.target.value}`)}
        className="w-28 rounded-md border border-border/60 bg-background/60 px-3 font-mono text-xs text-foreground"
      />
    </div>
  );
}
