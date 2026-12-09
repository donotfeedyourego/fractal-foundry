// The business this installation is set up for. These values pre-fill the
// setup screen and Settings on a new device; the owner can change any of them
// in the app, and what they save there always wins over this file.
import type { Settings } from "./types";

export const BUSINESS_PROFILE: Partial<Settings> = {
  business_name: "Prosperous Initiative Minds cc",
  registration_number: "2009/048826/23",
  contact_person: "Nhlakaniphoyezwe Sabata Zulu",
  phone: "073 438 4962",
  phone_alt: "081 593 0070",
  email: "zulusabata8@gmail.com",
  vendor_numbers: "GDE vendor no: 1100 173760",
  brand_color: "#2a4a68",
};

// Logo shipped with the app, used on documents until the owner uploads another.
export const DEFAULT_LOGO_URL = "/brand/logo.png";
