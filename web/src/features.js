import { createContext, createElement, useContext, useEffect, useState } from "react";
import { httpBase } from "./net.js";

// Premium stays hidden until the server says premiumEnabled is true.
// That server constant is the only switch.
const FeaturesContext = createContext({ premiumEnabled: false });

export function FeaturesProvider({ children }) {
  const [premiumEnabled, setPremiumEnabled] = useState(false);

  useEffect(() => {
    let gone = false;
    fetch(`${httpBase()}/features`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!gone) setPremiumEnabled(data?.premiumEnabled === true);
      })
      .catch(() => {
        if (!gone) setPremiumEnabled(false);
      });
    return () => {
      gone = true;
    };
  }, []);

  return createElement(FeaturesContext.Provider, { value: { premiumEnabled } }, children);
}

export function useFeatures() {
  return useContext(FeaturesContext);
}
