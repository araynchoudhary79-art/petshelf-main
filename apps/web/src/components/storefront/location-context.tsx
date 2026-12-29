"use client";

import * as React from "react";

const STORAGE_KEY = "petshelf.storefront.location";
const COOKIE_NAME = "petshelf_location";
const COOKIE_MAX_AGE = 2592000;
const DEFAULT_CITY = "Jaipur";
const PIN_CODE_PATTERN = /^[1-9][0-9]{5}$/;

export interface StoredLocation {
  city: string;
  pinCode: string | null;
}

export interface LocationContextValue extends StoredLocation {
  isModalOpen: boolean;
  isHydrated: boolean;
  setLocation: (city: string, pinCode?: string | null) => void;
  clearPin: () => void;
  openPinModal: () => void;
  closePinModal: () => void;
}

const LocationContext = React.createContext<LocationContextValue | null>(null);

function parseStoredLocation(raw: string | null): StoredLocation | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return null;
    const record = parsed as Record<string, unknown>;
    const city =
      typeof record.city === "string" && record.city.trim().length > 0
        ? record.city.trim()
        : DEFAULT_CITY;
    const pinCode =
      typeof record.pinCode === "string" && PIN_CODE_PATTERN.test(record.pinCode.trim())
        ? record.pinCode.trim()
        : null;
    return { city, pinCode };
  } catch {
    return null;
  }
}

function readCookieLocation(): string | null {
  try {
    const match = document.cookie.split("; ").find((entry) => entry.startsWith(`${COOKIE_NAME}=`));
    if (!match) return null;
    return decodeURIComponent(match.slice(COOKIE_NAME.length + 1));
  } catch {
    return null;
  }
}

function writeCookieLocation(location: StoredLocation): void {
  try {
    if (!location.pinCode) {
      document.cookie = `${COOKIE_NAME}=; Path=/; SameSite=Lax; Max-Age=0`;
      return;
    }
    const encoded = encodeURIComponent(JSON.stringify(location));
    document.cookie = `${COOKIE_NAME}=${encoded}; Path=/; SameSite=Lax; Max-Age=${COOKIE_MAX_AGE}`;
  } catch {
    // Ignore cookie write errors in restricted contexts.
  }
}

function persistLocation(location: StoredLocation): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(location));
  } catch {
    // Ignore storage quota or private-mode access errors.
  }
  writeCookieLocation(location);
}

export function LocationProvider({ children }: { children: React.ReactNode }) {
  const [city, setCity] = React.useState<string>(DEFAULT_CITY);
  const [pinCode, setPinCode] = React.useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = React.useState(false);
  const [isHydrated, setIsHydrated] = React.useState(false);

  React.useEffect(() => {
    const rawLocal = (() => {
      try {
        return window.localStorage.getItem(STORAGE_KEY);
      } catch {
        return null;
      }
    })();
    const stored = parseStoredLocation(rawLocal ?? readCookieLocation());
    if (stored) {
      setCity(stored.city);
      setPinCode(stored.pinCode);
    }
    setIsHydrated(true);
  }, []);

  const setLocation = React.useCallback((nextCity: string, nextPinCode: string | null = null) => {
    const normalizedCity = nextCity.trim() || DEFAULT_CITY;
    const normalizedPin =
      nextPinCode && PIN_CODE_PATTERN.test(nextPinCode.trim()) ? nextPinCode.trim() : null;
    setCity(normalizedCity);
    setPinCode(normalizedPin);
    persistLocation({ city: normalizedCity, pinCode: normalizedPin });
  }, []);

  const clearPin = React.useCallback(() => {
    setPinCode(null);
    persistLocation({ city, pinCode: null });
  }, [city]);

  const openPinModal = React.useCallback(() => setIsModalOpen(true), []);
  const closePinModal = React.useCallback(() => setIsModalOpen(false), []);

  const value = React.useMemo<LocationContextValue>(
    () => ({
      city,
      pinCode,
      isModalOpen,
      isHydrated,
      setLocation,
      clearPin,
      openPinModal,
      closePinModal,
    }),
    [city, pinCode, isModalOpen, isHydrated, setLocation, clearPin, openPinModal, closePinModal],
  );

  return <LocationContext.Provider value={value}>{children}</LocationContext.Provider>;
}

export function useLocation(): LocationContextValue {
  const context = React.useContext(LocationContext);
  if (!context) {
    throw new Error("useLocation must be used within a LocationProvider");
  }
  return context;
}
