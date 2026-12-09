import React from "react";

// The wrapper every third-party (21st.dev) component is rendered inside. data-part names the component, so it
// is easy to see which ones are on the page:
//   <Part id="tide-gauge"><TideGauge value={result.words} /></Part>
export function Part({ id, className, children }) {
  return (
    <div data-part={id} className={className}>
      {children}
    </div>
  );
}
