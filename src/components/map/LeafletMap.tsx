'use client';

import React, { useEffect, useRef } from 'react';
import type { Map as LeafletMapType, LayerGroup } from 'leaflet';
import 'leaflet/dist/leaflet.css';
import styles from './LeafletMap.module.css';

export interface MapPoint {
  id: string;
  lat: number;
  lng: number;
  /** Short pin label, e.g. a price */
  label: string;
  href?: string;
  title?: string;
}

export interface MapBounds {
  south: number;
  west: number;
  north: number;
  east: number;
}

interface LeafletMapProps {
  /** Approximate area circle (property page) */
  area?: { lat: number; lng: number; radiusM: number } | null;
  /** Price pins (search page) */
  points?: MapPoint[];
  /** Fallback centre when there are no points */
  center?: { lat: number; lng: number };
  zoom?: number;
  /** Called after the user pans or zooms (search this area) */
  onMoveEnd?: (bounds: MapBounds) => void;
  ariaLabel: string;
  className?: string;
  interactive?: boolean;
  /** Zoom the map to fit the points whenever they change */
  fitPoints?: boolean;
}

const INDIA_CENTER = { lat: 22.5, lng: 79 };
const TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a>';

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}

/**
 * OpenStreetMap map (Leaflet), loaded only in the browser. No API key needed.
 */
export function LeafletMap({ area, points, center, zoom, onMoveEnd, ariaLabel, className, interactive = true, fitPoints = false }: LeafletMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMapType | null>(null);
  const layerRef = useRef<LayerGroup | null>(null);
  const leafletRef = useRef<typeof import('leaflet') | null>(null);
  const onMoveEndRef = useRef(onMoveEnd);
  const fittingRef = useRef(false);

  useEffect(() => {
    onMoveEndRef.current = onMoveEnd;
  }, [onMoveEnd]);

  const drawLayers = () => {
    const L = leafletRef.current;
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!L || !map || !layer) return;
    layer.clearLayers();

    if (area) {
      L.circle([area.lat, area.lng], {
        radius: area.radiusM,
        color: '#607A66',
        weight: 2,
        fillColor: '#607A66',
        fillOpacity: 0.18,
      }).addTo(layer);
      fittingRef.current = true;
      map.setView([area.lat, area.lng], zoom ?? 14);
    }

    if (points && points.length > 0) {
      for (const p of points) {
        const icon = L.divIcon({
          className: styles.pinWrap,
          html: `<span class="${styles.pin}">${escapeHtml(p.label)}</span>`,
          iconSize: undefined,
        });
        const marker = L.marker([p.lat, p.lng], { icon, title: p.title || p.label, keyboard: true });
        if (p.href) {
          const safeHref = escapeHtml(p.href);
          marker.bindPopup(
            `<a class="${styles.popupLink}" href="${safeHref}"><strong>${escapeHtml(p.label)}</strong><br/>${escapeHtml(p.title || '')}</a>`
          );
        }
        marker.addTo(layer);
      }
      if (fitPoints) {
        fittingRef.current = true;
        map.fitBounds(L.latLngBounds(points.map((p) => [p.lat, p.lng] as [number, number])), { padding: [40, 40], maxZoom: 14 });
      }
    }
  };

  const drawRef = useRef(drawLayers);
  useEffect(() => {
    drawRef.current = drawLayers;
  });

  // Create the map once.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const L = await import('leaflet');
      if (cancelled || !containerRef.current || mapRef.current) return;
      leafletRef.current = L;
      const start = area ?? center ?? INDIA_CENTER;
      const map = L.map(containerRef.current, {
        center: [start.lat, start.lng],
        zoom: zoom ?? (area ? 14 : 5),
        scrollWheelZoom: false,
        dragging: interactive,
        touchZoom: interactive,
        doubleClickZoom: interactive,
        zoomControl: interactive,
        attributionControl: true,
      });
      L.tileLayer(TILE_URL, { maxZoom: 18, attribution: ATTRIBUTION }).addTo(map);
      layerRef.current = L.layerGroup().addTo(map);
      map.on('moveend', () => {
        if (fittingRef.current) {
          fittingRef.current = false;
          return;
        }
        const b = map.getBounds();
        onMoveEndRef.current?.({ south: b.getSouth(), west: b.getWest(), north: b.getNorth(), east: b.getEast() });
      });
      mapRef.current = map;
      drawRef.current();
    })();
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Redraw when the data changes.
  useEffect(() => {
    drawRef.current();
  }, [area?.lat, area?.lng, area?.radiusM, points]);

  return (
    <div
      ref={containerRef}
      className={`${styles.map} ${className || ''}`}
      role="region"
      aria-label={ariaLabel}
    />
  );
}

/** Fit the map to the given points (used by the search page when results change). */
export function boundsOf(points: { lat: number; lng: number }[]): MapBounds | null {
  if (points.length === 0) return null;
  let south = 90, north = -90, west = 180, east = -180;
  for (const p of points) {
    south = Math.min(south, p.lat);
    north = Math.max(north, p.lat);
    west = Math.min(west, p.lng);
    east = Math.max(east, p.lng);
  }
  return { south, west, north, east };
}
