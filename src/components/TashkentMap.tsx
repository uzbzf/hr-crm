'use client';

import React, { useEffect, useRef } from 'react';
import type L from 'leaflet';

export interface MapMarker {
  id: number | string;
  title: string;
  subtitle?: string;
  detail?: string;
  lat: number;
  lng: number;
  variant?: 'client' | 'office' | 'employee';
}

interface TashkentMapProps {
  markers?: MapMarker[];
  pickerMode?: boolean;
  selectedPosition?: { lat: number; lng: number } | null;
  onSelectPosition?: (pos: { lat: number; lng: number }) => void;
  onMarkerClick?: (marker: MapMarker) => void;
  selectedMarkerId?: number | string | null;
  routePoints?: Array<{ lat: number; lng: number }>;
  heightClass?: string;
}

const TASHKENT_CENTER: [number, number] = [41.3111, 69.2797];

export function TashkentMap({
  markers = [],
  pickerMode = false,
  selectedPosition = null,
  onSelectPosition,
  onMarkerClick,
  selectedMarkerId = null,
  routePoints = [],
  heightClass = 'h-72',
}: TashkentMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersLayerRef = useRef<L.LayerGroup | null>(null);
  const routeLayerRef = useRef<L.LayerGroup | null>(null);
  const pickerMarkerRef = useRef<L.Marker | null>(null);
  const leafletRef = useRef<typeof L | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function initMap() {
      if (!containerRef.current || mapRef.current) return;
      const leaflet = (await import('leaflet')).default;
      if (cancelled || !containerRef.current) return;

      leafletRef.current = leaflet;

      const initialCenter: [number, number] = selectedPosition
        ? [selectedPosition.lat, selectedPosition.lng]
        : TASHKENT_CENTER;

      const map = leaflet.map(containerRef.current, {
        center: initialCenter,
        zoom: 12,
        zoomControl: true,
      });

      // Free OpenStreetMap tiles — no registration, no API key required
      leaflet
        .tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; OpenStreetMap contributors',
          maxZoom: 19,
        })
        .addTo(map);

      routeLayerRef.current = leaflet.layerGroup().addTo(map);
      markersLayerRef.current = leaflet.layerGroup().addTo(map);
      mapRef.current = map;

      if (pickerMode && onSelectPosition) {
        map.on('click', (e: L.LeafletMouseEvent) => {
          const lat = Number(e.latlng.lat.toFixed(5));
          const lng = Number(e.latlng.lng.toFixed(5));
          onSelectPosition({ lat, lng });
        });
      }
    }

    initMap();

    return () => {
      cancelled = true;
      if (mapRef.current) {
        mapRef.current.remove();
        mapRef.current = null;
        markersLayerRef.current = null;
        routeLayerRef.current = null;
        pickerMarkerRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickerMode]);

  useEffect(() => {
    const leaflet = leafletRef.current;
    const layer = markersLayerRef.current;
    if (!leaflet || !layer) return;

    layer.clearLayers();

    for (const m of markers) {
      const isSelected = selectedMarkerId !== null && m.id === selectedMarkerId;
      const ring = isSelected ? '0 0 0 8px rgba(56,189,248,0.45),' : '';
      const style =
        m.variant === 'office'
          ? `width:22px;height:22px;border-radius:8px;background:linear-gradient(135deg,#10b981,#06b6d4);border:3px solid #fff;box-shadow:${ring}0 4px 16px rgba(16,185,129,0.75);`
          : m.variant === 'employee'
            ? `width:${isSelected ? 24 : 20}px;height:${isSelected ? 24 : 20}px;border-radius:9999px;background:linear-gradient(135deg,${isSelected ? '#38bdf8,#6366f1' : '#f59e0b,#ef4444'});border:3px solid #fff;box-shadow:${ring}0 0 0 6px rgba(245,158,11,0.28),0 4px 14px rgba(245,158,11,0.75);`
            : `width:16px;height:16px;border-radius:9999px;background:linear-gradient(135deg,#6366f1,#06b6d4);border:2.5px solid #ffffff;box-shadow:${ring}0 4px 12px rgba(6,182,212,0.55);`;

      const size = m.variant === 'office' ? 22 : m.variant === 'employee' ? (isSelected ? 24 : 20) : 16;
      const markerIcon = leaflet.divIcon({
        className: 'custom-crm-pin',
        html: `<div style="${style}"></div>`,
        iconSize: [size, size],
        iconAnchor: [size / 2, size / 2],
      });

      const marker = leaflet.marker([m.lat, m.lng], { icon: markerIcon });
      const popupHtml = `
        <div style="min-width:170px;font-size:12px;line-height:1.45;">
          <div style="font-weight:700;font-size:13px;color:#fff;margin-bottom:2px;">${m.title}</div>
          ${m.subtitle ? `<div style="color:#94a3b8;">${m.subtitle}</div>` : ''}
          ${m.detail ? `<div style="color:#38bdf8;margin-top:4px;">${m.detail}</div>` : ''}
        </div>
      `;
      marker.bindPopup(popupHtml);
      if (onMarkerClick) {
        marker.on('click', () => onMarkerClick(m));
      }
      marker.addTo(layer);
    }
  }, [markers, onMarkerClick, selectedMarkerId]);

  useEffect(() => {
    const leaflet = leafletRef.current;
    const layer = routeLayerRef.current;
    if (!leaflet || !layer) return;

    layer.clearLayers();
    if (!routePoints || routePoints.length < 2) return;

    const latLngs: Array<[number, number]> = routePoints.map((p) => [p.lat, p.lng]);

    // Soft glow behind the route
    leaflet
      .polyline(latLngs, {
        color: '#38bdf8',
        weight: 8,
        opacity: 0.25,
        lineCap: 'round',
        lineJoin: 'round',
      })
      .addTo(layer);

    // Main dashed route line
    leaflet
      .polyline(latLngs, {
        color: '#38bdf8',
        weight: 3.5,
        opacity: 0.95,
        dashArray: '8 6',
        lineCap: 'round',
        lineJoin: 'round',
      })
      .addTo(layer);

    // Start point marker
    const startPt = latLngs[0];
    leaflet
      .circleMarker(startPt, {
        radius: 6,
        color: '#ffffff',
        weight: 2,
        fillColor: '#10b981',
        fillOpacity: 1,
      })
      .addTo(layer);
  }, [routePoints]);

  useEffect(() => {
    const leaflet = leafletRef.current;
    const map = mapRef.current;
    if (!pickerMode || !leaflet || !map || !selectedPosition) return;

    const pickerIcon = leaflet.divIcon({
      className: 'custom-picker-pin',
      html: `<div style="width:22px;height:22px;border-radius:9999px;background:linear-gradient(135deg,#f59e0b,#ef4444);border:3px solid #ffffff;box-shadow:0 4px 18px rgba(245,158,11,0.75);"></div>`,
      iconSize: [22, 22],
      iconAnchor: [11, 11],
    });

    if (pickerMarkerRef.current) {
      pickerMarkerRef.current.setLatLng([selectedPosition.lat, selectedPosition.lng]);
    } else {
      pickerMarkerRef.current = leaflet
        .marker([selectedPosition.lat, selectedPosition.lng], { icon: pickerIcon })
        .addTo(map);
    }
  }, [pickerMode, selectedPosition]);

  return (
    <div
      ref={containerRef}
      className={`w-full ${heightClass} rounded-2xl overflow-hidden border border-white/10 shadow-inner`}
    />
  );
}
