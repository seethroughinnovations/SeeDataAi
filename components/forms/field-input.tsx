"use client";
import { useEffect, useRef, useState } from "react";
import { Star, Upload, X, MapPin, Navigation } from "lucide-react";
import type { Answer, Field } from "@/lib/types";
import { Dropdown } from "@/components/ui";

const imageLimit = 1024 * 1024;
export function FieldInput({ field, value, onChange }: { field: Field; value?: Answer; onChange: (value: Answer) => void }) {
  const [uploadError, setUploadError] = useState("");
  const [locating, setLocating] = useState(false);
  const [locationError, setLocationError] = useState("");
  const locationRequest = useRef(0);
  useEffect(() => () => { locationRequest.current++; }, []);
  const options = field.options || [];
  if (field.type === "rating") return <div className="rating" role="group" aria-label={field.label}>{[1, 2, 3, 4, 5].map(n => <button key={n} type="button" aria-label={`Rate ${n} out of 5`} aria-pressed={value === n} onClick={() => onChange(n)}><Star size={24} fill={Number(value || 0) >= n ? "currentColor" : "none"} /></button>)}</div>;
  if (field.type === "select") return <Dropdown label={field.label} value={String(value ?? "")} onChange={onChange} required={field.required} options={options.map(o => ({ value: o, label: o }))} />;
  if (field.type === "radio" || field.type === "checkbox") return <div className="choices" role="group" aria-label={field.label}>{options.map((o, i) => <label key={i}><input type={field.type} name={field.id} checked={field.type === "radio" ? value === o : Array.isArray(value) && value.includes(o)} onChange={e => field.type === "radio" ? onChange(o) : onChange(e.target.checked ? [...(Array.isArray(value) ? value : []), o] : (Array.isArray(value) ? value : []).filter(v => v !== o))} />{o}</label>)}</div>;
  if (field.type === "geolocation") return <div className="location-control">
    <button type="button" className="btn btn-secondary" disabled={locating} onClick={() => {
      setLocationError("");
      if (!navigator.geolocation) { setLocationError("Location is unavailable. Use HTTPS or localhost and check your browser settings."); return; }
      setLocating(true);
      const request = ++locationRequest.current;
      navigator.geolocation.getCurrentPosition(async position => {
        const coordinates = `${position.coords.latitude.toFixed(6)}, ${position.coords.longitude.toFixed(6)}`;
        let place = "";
        try {
          const params = new URLSearchParams({ latitude: String(position.coords.latitude), longitude: String(position.coords.longitude), localityLanguage: "en" });
          const response = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?${params}`, { signal: AbortSignal.timeout(8000), referrerPolicy: "no-referrer" });
          if (!response.ok) throw new Error("Location lookup failed");
          const result = await response.json() as { locality?: unknown; city?: unknown; principalSubdivision?: unknown; countryName?: unknown };
          const parts = [result.locality, result.city, result.principalSubdivision, result.countryName].filter((part): part is string => typeof part === "string" && !!part.trim()).map(part => part.trim().replace(/[|\r\n]/g, " ").slice(0, 150));
          place = [...new Set(parts)].join(", ").slice(0, 500);
        } catch { /* Coordinates remain usable if the place lookup fails. */ }
        if (request !== locationRequest.current) return;
        setLocating(false);
        onChange(place ? `${place} | ${coordinates}` : coordinates);
        if (!place) setLocationError("Place details are unavailable. Your coordinates have been captured.");
      }, error => {
        if (request !== locationRequest.current) return;
        setLocating(false);
        setLocationError(error.code === 1 ? "Location permission was denied. Allow location access in your browser settings and try again." : error.code === 3 ? "Location request timed out. Please try again." : "Your location could not be determined. Check device location settings and try again.");
      }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
    }}><Navigation size={16} /> {locating ? "Finding location…" : value ? "Update current location" : "Use current location"}</button>
    <small>Your browser will ask for permission. Coordinates are sent to BigDataCloud to find your approximate locality.</small>
    {typeof value === "string" && value && <div className="location-result"><MapPin size={16} /><span>{value.includes(" | ") ? <><strong>{value.split(" | ")[0]}</strong><br /><small>{value.split(" | ")[1]}</small></> : value}</span><button type="button" className="link" onClick={() => { locationRequest.current++; setLocating(false); setLocationError(""); onChange(""); }}>Clear</button></div>}
    {locationError && <p className="error" role="alert">{locationError}</p>}
  </div>;
  if (field.type === "image" || field.type === "images") {
    const images = field.type === "image" ? (typeof value === "string" && value ? [value] : []) : Array.isArray(value) ? value : [];
    return <div className="image-upload"><label className="upload-control"><Upload size={18} /><span>{field.type === "images" ? "Choose images" : "Choose an image"}</span><input type="file" accept="image/png,image/jpeg,image/webp" multiple={field.type === "images"} onChange={async e => { const files = Array.from(e.target.files || []); e.target.value = ""; if (!files.length) return; if (files.length + (field.type === "images" ? images.length : 0) > 4 || files.some(f => !["image/png", "image/jpeg", "image/webp"].includes(f.type) || f.size > imageLimit)) { setUploadError("Choose up to 4 PNG, JPEG or WebP images, each under 1 MB."); return; } setUploadError(""); try { const data = await Promise.all(files.map(f => new Promise<string>((resolve, reject) => { const reader = new FileReader(); reader.onload = () => resolve(String(reader.result)); reader.onerror = () => reject(new Error("Could not read image.")); reader.readAsDataURL(f); }))); onChange(field.type === "image" ? data[0] : [...images, ...data]); } catch { setUploadError("Could not read the image. Try again."); } }} /></label><small>PNG, JPEG or WebP · up to 1 MB each{field.type === "images" ? " · up to 4 images" : ""}</small>{uploadError && <p className="error" role="alert">{uploadError}</p>}<div className="image-thumbnails">{images.map((src, i) => <div key={i}><img src={src} alt={`Selected image ${i + 1}`} /><button type="button" aria-label={`Remove image ${i + 1}`} onClick={() => onChange(field.type === "image" ? "" : images.filter((_, n) => n !== i))}><X size={14} /></button></div>)}</div></div>;
  }
  if (field.type === "date_range") { const dates = Array.isArray(value) ? value : ["", ""]; return <div className="date-range"><label>Start date<input aria-label={`${field.label} start date`} type="date" value={dates[0] || ""} onChange={e => onChange([e.target.value, dates[1] || ""])} required={field.required || !!dates[1]} /></label><label>End date<input aria-label={`${field.label} end date`} type="date" min={dates[0] || undefined} value={dates[1] || ""} onChange={e => onChange([dates[0] || "", e.target.value])} required={field.required || !!dates[0]} /></label></div>; }
  if (field.type === "textarea") return <textarea rows={4} value={String(value ?? "")} placeholder={field.placeholder} required={field.required} onChange={e => onChange(e.target.value)} />;
  return <input aria-label={field.label} type={field.type === "datetime" ? "datetime-local" : field.type === "phone" ? "tel" : field.type === "location" ? "text" : field.type} value={String(value ?? "")} placeholder={field.placeholder || (field.type === "location" ? "Enter a location or address" : undefined)} required={field.required} pattern={field.type === "phone" ? "[+]?[0-9 ()-]{7,25}" : undefined} title={field.type === "phone" ? "Enter a valid phone number including 7 to 15 digits." : undefined} onChange={e => onChange(e.target.value)} />;
}
