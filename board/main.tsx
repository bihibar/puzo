import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { App } from "./App";
import { Projects } from "./Projects";
import "@fontsource-variable/inter";
import "./styles.css";

// #/projects lists every project this computer has used Puzo in; everything else is the canvas.
// A Puzo started outside a project only has the list.
function Root() {
  const [hash, setHash] = useState(location.hash);
  const [home, setHome] = useState<boolean | null>(null);
  useEffect(() => {
    const on = () => setHash(location.hash);
    addEventListener("hashchange", on);
    fetch("/api/status").then((r) => r.json()).then((s) => setHome(!!s.home)).catch(() => setHome(false));
    return () => removeEventListener("hashchange", on);
  }, []);
  if (home === null) return <div className="loading" />;
  return home || hash.startsWith("#/projects") ? <Projects home={home} /> : <App />;
}

createRoot(document.getElementById("root")!).render(<Root />);
