import { MapContainer, TileLayer } from "react-leaflet";
import type { ReactNode } from "react";
import type { LatLngExpression, Map as LMap } from "leaflet";

declare const __VWORLD_KEY__: string;

type Props = {
  center: LatLngExpression;
  zoom: number;
  style?: "white" | "Base";
  children?: ReactNode;
  className?: string;
  onReady?: (m: LMap) => void;
  scrollWheelZoom?: boolean;
};

/** VWorld 배경지도 (키가 없으면 OpenStreetMap). */
export default function BaseMap({ center, zoom, style = "white", children, className, onReady, scrollWheelZoom = true }: Props) {
  const key = __VWORLD_KEY__;
  return (
    <MapContainer center={center} zoom={zoom} className={className} zoomControl={false}
      scrollWheelZoom={scrollWheelZoom} ref={(m) => { if (m && onReady) onReady(m); }} attributionControl>
      {key ? (
        <TileLayer url={`https://api.vworld.kr/req/wmts/1.0.0/${key}/${style}/{z}/{y}/{x}.png`}
          attribution='배경지도 &copy; <a href="https://www.vworld.kr">VWorld</a>' maxZoom={19} />
      ) : (
        <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="&copy; OpenStreetMap" />
      )}
      {children}
    </MapContainer>
  );
}
