"use client";

import { createContext, useContext, type ReactNode } from "react";

const HeaderNotificationContext = createContext<ReactNode>(null);

export function HeaderNotificationProvider({ button, children }: { button: ReactNode; children: ReactNode }) {
  return <HeaderNotificationContext.Provider value={button}>{children}</HeaderNotificationContext.Provider>;
}

export function HeaderNotification() {
  const button = useContext(HeaderNotificationContext);
  return button ? <span className="hidden shrink-0 lg:inline-flex print:hidden">{button}</span> : null;
}
