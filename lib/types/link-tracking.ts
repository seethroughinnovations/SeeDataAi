export type LinkEventType = "view" | "start" | "submit";
export interface LinkEventInput {
  type: LinkEventType;
  visitorKey?: string;
  referrer?: string;
  utmSource?: string;
  utmMedium?: string;
  utmCampaign?: string;
  userAgent?: string;
}
export interface LinkFormStats {
  formId: string;
  title: string;
  views: number;
  starts: number;
  submits: number;
  uniqueVisitors: number;
  conversionRate: number;
  startRate: number;
}
export interface LinkSeriesPoint {
  date: string;
  views: number;
  starts: number;
  submits: number;
}
export interface LinkBreakdownItem {
  label: string;
  value: number;
}
export interface LinkTrackingDashboard {
  surveyId: string;
  rangeDays: number | null;
  totals: {
    views: number;
    starts: number;
    submits: number;
    uniqueVisitors: number;
    conversionRate: number;
    startRate: number;
  };
  series: LinkSeriesPoint[];
  forms: LinkFormStats[];
  referrers: LinkBreakdownItem[];
  devices: LinkBreakdownItem[];
  sources: LinkBreakdownItem[];
  recent: LinkActivityEvent[];
}

export interface LinkActivityEvent {
  id: string;
  formId: string;
  formTitle: string;
  type: LinkEventType;
  at: string;
  referrer: string;
  source: string;
  device: string;
}

export interface LinkActivityPage {
  total: number;
  rows: LinkActivityEvent[];
}
