import React, { useEffect, useRef, useState, useCallback } from 'react';
import L from 'leaflet';
import {
  Layers,
  Compass,
  Sliders,
  Info,
  Locate,
  LocateFixed,
  Loader2,
  X,
  RefreshCw,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  RotateCcw,
  Sparkles,
  ChevronUp,
  ChevronDown,
  Check,
  Radio,
} from 'lucide-react';
import { Segmented } from '../nova/Segmented';
import { faces } from '../nova/Face';
import { Station, SensorTypeId } from '../types/sab';
import { ensureNotificationPermission } from '../services/notifications';
import { fetchRadarFrames, BUNDLED_RADAR_URL, type RadarFrame } from '../services/radarApi';
import {
  classifyRainfall,
  classifyTemperature,
  classifyHumidity,
  isCurrentlyRaining,
  formatReadingDateTime,
} from '../utils/sabLogic';

interface SABMapProps {
  stations: Station[];
  allStations: Station[];
  currentSensorType: SensorTypeId;
  selectedStation: Station | null;
  onSelectStation: (station: Station | null) => void;
  onOpenStationHistory: (station: Station) => void;
  localidadesGeoJson: any;
  showRadar: boolean;
  onToggleRadar: (show: boolean) => void;
  radarOpacity: number;
  onChangeRadarOpacity: (opacity: number) => void;
  radarNonce?: number;
  onRefreshRadar?: () => void;
  onLocationChange?: (coords: { lat: number; lng: number } | null) => void;
  onLocatingStateChange?: (isLocating: boolean) => void;
  triggerGpsKey?: number;
  radarMode?: 'animated' | 'live';
  onChangeRadarMode?: (mode: 'animated' | 'live') => void;
}

/**
 * Where a station's 18 px triangle sits on its coordinates: its centroid, two thirds of the way down (the triangle
 * images fill their boxes), so the shape's visual centre is the station's point.
 */
const TRIANGLE_ANCHOR: [number, number] = [9, 12];

const BASEMAP_TILES: Record<
  string,
  {
    name: string;
    url: string;
    labelsUrl?: string;
    attribution: string;
    subdomains: string;
    className: string;
  }
> = {
  dark: {
    name: 'Oscuro',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Base/MapServer/tile/{z}/{y}/{x}',
    labelsUrl: 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/World_Dark_Gray_Reference/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; <a href="https://www.esri.com/" target="_blank" rel="noreferrer">Esri</a> &mdash; Esri, DeLorme, NAVTEQ',
    subdomains: 'abc',
    className: 'dark-tiles',
  },
  light: {
    name: 'Claro',
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
    subdomains: 'abc',
    className: '',
  },
  satellite: {
    name: 'Satellite',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; Esri &copy; Earthstar Geographics',
    subdomains: 'abc',
    className: '',
  },
};

/**
 * Smooths and anti-aliases the raw 120x120 IDIGER radar reflectivity PNG
 * using multi-pass bicubic upsampling and soft Gaussian filtering to eliminate blocky pixelation
 * while preserving Doppler reflectivity dBZ colors and transparency.
 *
 * Uses same-origin fetch with session credentials to work seamlessly behind Google Cloud authentication proxies.
 */
async function treatRadarImage(rawUrl: string): Promise<string> {
  try {
    const res = await fetch(rawUrl, {
      credentials: 'same-origin',
      cache: 'no-store',
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const blob = await res.blob();
    const blobUrl = URL.createObjectURL(blob);

    return await new Promise<string>((resolve) => {
      const img = new Image();
      img.onload = () => {
        try {
          const srcW = img.naturalWidth || 120;
          const srcH = img.naturalHeight || 120;

          // Pass 1: Upsample 2x to smooth out nearest-neighbor grid
          const c1 = document.createElement('canvas');
          c1.width = srcW * 2;
          c1.height = srcH * 2;
          const ctx1 = c1.getContext('2d');
          if (!ctx1) {
            URL.revokeObjectURL(blobUrl);
            resolve(blobUrl);
            return;
          }
          ctx1.imageSmoothingEnabled = true;
          ctx1.imageSmoothingQuality = 'high';
          ctx1.drawImage(img, 0, 0, c1.width, c1.height);

          // Pass 2: Upsample to 480x480 with soft Gaussian anti-aliasing
          const targetSize = 480;
          const c2 = document.createElement('canvas');
          c2.width = targetSize;
          c2.height = targetSize;
          const ctx2 = c2.getContext('2d');
          if (!ctx2) {
            URL.revokeObjectURL(blobUrl);
            resolve(blobUrl);
            return;
          }
          ctx2.imageSmoothingEnabled = true;
          ctx2.imageSmoothingQuality = 'high';
          ctx2.filter = 'blur(1.6px)';
          ctx2.drawImage(c1, 0, 0, targetSize, targetSize);
          ctx2.filter = 'none';

          URL.revokeObjectURL(blobUrl);
          resolve(c2.toDataURL('image/png'));
        } catch {
          URL.revokeObjectURL(blobUrl);
          resolve(blobUrl);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(blobUrl);
        resolve(rawUrl);
      };
      img.src = blobUrl;
    });
  } catch (err) {
    console.warn('Could not treat radar image via canvas:', err);
    return rawUrl;
  }
}

export const SABMap: React.FC<SABMapProps> = ({
  stations,
  allStations,
  currentSensorType,
  selectedStation,
  onSelectStation,
  onOpenStationHistory,
  localidadesGeoJson,
  showRadar,
  onToggleRadar,
  radarOpacity,
  onChangeRadarOpacity,
  radarNonce,
  onRefreshRadar,
  onLocationChange,
  onLocatingStateChange,
  triggerGpsKey,
}) => {
  const mapContainerRef = useRef<HTMLDivElement>(null);
  const mapInstanceRef = useRef<L.Map | null>(null);
  const tileLayerRef = useRef<L.TileLayer | null>(null);
  const labelsTileLayerRef = useRef<L.TileLayer | null>(null);
  const markersGroupRef = useRef<L.LayerGroup | null>(null);
  const localidadesLayerRef = useRef<L.GeoJSON | null>(null);
  const radarOverlayRef = useRef<L.ImageOverlay | null>(null);
  const markerByStationIdRef = useRef<Map<number, L.Marker>>(new Map());
  const userMarkerRef = useRef<L.Marker | null>(null);
  const userCircleRef = useRef<L.Circle | null>(null);

  const [currentBasemap, setCurrentBasemap] = useState<keyof typeof BASEMAP_TILES>('dark');
  const [showBasemapMenu, setShowBasemapMenu] = useState(false);
  const [showRadarControls, setShowRadarControls] = useState(false);
  const [showLocalidades, setShowLocalidades] = useState(true);
  const [showRadarScale, setShowRadarScale] = useState(false);
  const [radarScanTime, setRadarScanTime] = useState<string>('');
  const [isRadarRefreshing, setIsRadarRefreshing] = useState(false);

  // IDIGER Radar Animation States (from inicio.html)
  const [radarFrames, setRadarFrames] = useState<RadarFrame[]>([]);
  const [activeFrameIndex, setActiveFrameIndex] = useState<number>(0);
  const [isPlayingRadar, setIsPlayingRadar] = useState<boolean>(false);
  const [isLiveMode, setIsLiveMode] = useState<boolean>(true);
  const [playbackSpeed] = useState<number>(2); // Default to 2x playback speed

  // GPS Location state
  const [isLocating, setIsLocating] = useState(false);
  const [hasLocation, setHasLocation] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);

  const onLocationChangeRef = useRef(onLocationChange);
  useEffect(() => {
    onLocationChangeRef.current = onLocationChange;
  }, [onLocationChange]);

  const onLocatingStateChangeRef = useRef(onLocatingStateChange);
  useEffect(() => {
    onLocatingStateChangeRef.current = onLocatingStateChange;
  }, [onLocatingStateChange]);

  // Update parent about locating state
  const setLocatingState = useCallback((locating: boolean) => {
    setIsLocating(locating);
    onLocatingStateChangeRef.current?.(locating);
  }, []);

  // Get current user GPS location and pinpoint on map
  const handleGetLocation = useCallback((shouldCenterAndZoom: boolean = false, silent: boolean = false) => {
    if (typeof window === 'undefined' || !navigator.geolocation) {
      setLocationError('Tu dispositivo o navegador no soporta geolocalización GPS.');
      setTimeout(() => setLocationError(null), 5000);
      return;
    }

    const map = mapInstanceRef.current;
    if (!map) return;

    if (!silent) {
      setLocatingState(true);
      setLocationError(null);
    }

    navigator.geolocation.getCurrentPosition(
      (pos) => {
        try {
          const rawLat = pos?.coords?.latitude;
          const rawLng = pos?.coords?.longitude;
          const rawAccuracy = pos?.coords?.accuracy;

          const latitude = typeof rawLat === 'number' && !isNaN(rawLat) ? rawLat : null;
          const longitude = typeof rawLng === 'number' && !isNaN(rawLng) ? rawLng : null;

          if (latitude === null || longitude === null) {
            setLocatingState(false);
            setLocationError('No se pudieron leer coordenadas GPS válidas.');
            setTimeout(() => setLocationError(null), 5000);
            return;
          }

          const accuracy =
            typeof rawAccuracy === 'number' && !isNaN(rawAccuracy) && rawAccuracy > 0
              ? Math.max(rawAccuracy, 25)
              : 30;

          setLocatingState(false);
          setHasLocation(true);
          onLocationChangeRef.current?.({ lat: latitude, lng: longitude });

          // Silent background refresh: just move the existing marker (keeps popups open)
          if (silent && userMarkerRef.current && userCircleRef.current) {
            userMarkerRef.current.setLatLng([latitude, longitude]);
            userCircleRef.current.setLatLng([latitude, longitude]);
            userCircleRef.current.setRadius(accuracy);
            return;
          }

          // Safe clean up of previous user location layers
          try {
            if (userMarkerRef.current && mapInstanceRef.current) {
              mapInstanceRef.current.removeLayer(userMarkerRef.current);
            }
          } catch {}
          userMarkerRef.current = null;

          try {
            if (userCircleRef.current && mapInstanceRef.current) {
              mapInstanceRef.current.removeLayer(userCircleRef.current);
            }
          } catch {}
          userCircleRef.current = null;

          // Add accuracy buffer circle safely
          const circle = L.circle([latitude, longitude], {
            radius: accuracy,
            color: '#8FCBFF',
            weight: 1,
            opacity: 0.6,
            fillColor: '#8FCBFF',
            fillOpacity: 0.08,
          }).addTo(map);
          userCircleRef.current = circle;

          // You: a hot white core in a ring of the light, breathing
          const userIcon = L.divIcon({
            className: 'sab-user-gps-marker',
            html: `<div class="sab-you pointer-events-auto cursor-pointer"><span></span></div>`,
            iconSize: [32, 32],
            iconAnchor: [16, 16],
            popupAnchor: [0, -14],
          });

          const marker = L.marker([latitude, longitude], {
            icon: userIcon,
            zIndexOffset: 1500,
          }).addTo(map);

          marker.bindPopup(`
            <div class="px-4 pt-3.5 pb-3 min-w-[220px]">
              <div class="nv-section">Tu ubicación</div>
              <div class="mt-3 flex justify-between gap-4 text-[11px]">
                <span class="text-[var(--muted)]">Coordenadas</span>
                <span class="text-[var(--text)]">${latitude.toFixed(5)}, ${longitude.toFixed(5)}</span>
              </div>
              <div class="mt-2 flex justify-between gap-4 text-[11px]">
                <span class="text-[var(--muted)]">Precisión</span>
                <span class="text-[var(--text)]">±${Math.round(accuracy)} m</span>
              </div>
              <div class="nv-hint mt-2.5">Tu posición entre las estaciones del SAB.</div>
            </div>
          `);

          userMarkerRef.current = marker;

          // Calculate distance to Bogotá center (Plaza de Bolívar: 4.62685, -74.0683)
          const R = 6371e3;
          const toRad = (deg: number) => (deg * Math.PI) / 180;
          const dLat = toRad(4.62685 - latitude);
          const dLon = toRad(-74.0683 - longitude);
          const a =
            Math.sin(dLat / 2) * Math.sin(dLat / 2) +
            Math.cos(toRad(latitude)) * Math.cos(toRad(4.62685)) *
            Math.sin(dLon / 2) * Math.sin(dLon / 2);
          const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
          const distToBogota = R * c;

          // If the user requested centering
          if (shouldCenterAndZoom) {
            // Check if user is in Bogotá or nearby metropolitan region (within 70 km)
            if (distToBogota <= 70000) {
              // Smoothly pan to location keeping current zoom level intact (no zoom in)
              map.panTo([latitude, longitude], {
                duration: 1.0,
              });

              setTimeout(() => {
                try {
                  if (
                    userMarkerRef.current === marker &&
                    mapInstanceRef.current &&
                    mapInstanceRef.current.hasLayer(marker)
                  ) {
                    marker.openPopup();
                  }
                } catch {}
              }, 1100);
            } else {
              // User is outside Bogotá (e.g. testing from another city or abroad)
              const km = Math.round(distToBogota / 1000);
              setLocationError(
                `Tu GPS está a ${km} km de Bogotá. Mostrando las estaciones del SAB en Bogotá.`
              );
              setTimeout(() => setLocationError(null), 6000);
            }
          }
        } catch (err) {
          console.error('Error handling GPS position:', err);
          setLocatingState(false);
          setLocationError('Error al procesar coordenadas GPS.');
          setTimeout(() => setLocationError(null), 5000);
        }
      },
      (err) => {
        setLocatingState(false);
        if (silent) return;
        let msg = 'No se pudo obtener tu ubicación GPS.';
        if (err.code === err.PERMISSION_DENIED) {
          msg = 'Permiso denegado. Habilita el permiso de ubicación en tu navegador.';
        } else if (err.code === err.TIMEOUT) {
          msg = 'Se agotó el tiempo de espera al buscar tu señal GPS.';
        }
        setLocationError(msg);
        setTimeout(() => setLocationError(null), 5000);
      },
      {
        enableHighAccuracy: true,
        timeout: 10000,
        maximumAge: 20000,
      }
    );
  }, [setLocatingState, onLocationChange]);

  // Initialize Map
  useEffect(() => {
    if (!mapContainerRef.current || mapInstanceRef.current) return;

    // Initial Center matching https://evp.sire.gov.co/radar_animate/inicio.html#11/4.6457/-74.0957
    const initialLat = 4.6457;
    const initialLng = -74.0957;
    const initialZoom = 11;

    const map = L.map(mapContainerRef.current, {
      center: [initialLat, initialLng],
      zoom: initialZoom,
      zoomControl: false,
      attributionControl: false,
      minZoom: 9,
      maxZoom: 18,
    });

    // Suppress default Leaflet prefix / flag for a clean UI
    if (map.attributionControl) {
      map.attributionControl.setPrefix(false);
    }

    // Initial Base Tile Layer
    const activeBasemapConfig = BASEMAP_TILES[currentBasemap];
    const tileLayer = L.tileLayer(activeBasemapConfig.url, {
      attribution: activeBasemapConfig.attribution,
      subdomains: activeBasemapConfig.subdomains || 'abc',
      className: activeBasemapConfig.className || '',
      maxZoom: 19,
    }).addTo(map);

    tileLayerRef.current = tileLayer;

    // Add labels layer if present (e.g. for dark basemap)
    if (activeBasemapConfig.labelsUrl) {
      const labelsLayer = L.tileLayer(activeBasemapConfig.labelsUrl, {
        subdomains: activeBasemapConfig.subdomains || 'abc',
        maxZoom: 19,
      }).addTo(map);
      labelsTileLayerRef.current = labelsLayer;
    }

    // Layer group for station markers
    const markersGroup = L.layerGroup().addTo(map);
    markersGroupRef.current = markersGroup;

    mapInstanceRef.current = map;

    // Automatically activate GPS detection by default (without zooming in)
    // Ask for notification permission first, then GPS (Android shows one permission dialog at a time)
    ensureNotificationPermission().then(() => handleGetLocation(false));

    return () => {
      if (tileLayerRef.current) {
        tileLayerRef.current.remove();
        tileLayerRef.current = null;
      }
      if (labelsTileLayerRef.current) {
        labelsTileLayerRef.current.remove();
        labelsTileLayerRef.current = null;
      }
      if (userMarkerRef.current) {
        userMarkerRef.current.remove();
        userMarkerRef.current = null;
      }
      if (userCircleRef.current) {
        userCircleRef.current.remove();
        userCircleRef.current = null;
      }
      map.remove();
      mapInstanceRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Refresh the GPS position every 30 s while the app is on screen
  const handleGetLocationRef = useRef(handleGetLocation);
  useEffect(() => {
    handleGetLocationRef.current = handleGetLocation;
  }, [handleGetLocation]);
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') {
        handleGetLocationRef.current(false, true);
      }
    }, 30000);
    return () => clearInterval(id);
  }, []);

  // Handle external GPS trigger (e.g. from Header badge)
  useEffect(() => {
    if (triggerGpsKey && triggerGpsKey > 0) {
      handleGetLocation(true);
    }
  }, [triggerGpsKey, handleGetLocation]);

  // Update Base Tile Layer
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }
    if (labelsTileLayerRef.current) {
      map.removeLayer(labelsTileLayerRef.current);
      labelsTileLayerRef.current = null;
    }

    const activeConfig = BASEMAP_TILES[currentBasemap];
    const newLayer = L.tileLayer(activeConfig.url, {
      attribution: activeConfig.attribution,
      subdomains: activeConfig.subdomains || 'abc',
      className: activeConfig.className || '',
      maxZoom: 19,
    }).addTo(map);

    tileLayerRef.current = newLayer;

    if (activeConfig.labelsUrl) {
      const newLabels = L.tileLayer(activeConfig.labelsUrl, {
        subdomains: activeConfig.subdomains || 'abc',
        maxZoom: 19,
      }).addTo(map);
      labelsTileLayerRef.current = newLabels;
    }
  }, [currentBasemap]);

  // Update Localidades GeoJSON Layer
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (localidadesLayerRef.current) {
      map.removeLayer(localidadesLayerRef.current);
      localidadesLayerRef.current = null;
    }

    if (showLocalidades && localidadesGeoJson) {
      const isDark = currentBasemap === 'dark';

      const geoLayer = L.geoJSON(localidadesGeoJson, {
        style: {
          color: isDark ? '#ADD6F8' : '#2F7FE8',
          weight: 1,
          className: 'sab-locality',
          opacity: isDark ? 0.42 : 0.7,
          fillColor: isDark ? '#ADD6F8' : '#2F7FE8',
          fillOpacity: 0.015,
          dashArray: '4, 4',
        },
        onEachFeature: (feature, layer) => {
          const rawName =
            feature.properties?.NOMBRE ||
            feature.properties?.LocNombre ||
            feature.properties?.nombre ||
            '';
          if (rawName) {
            const formattedName = rawName
              .toLowerCase()
              .split(' ')
              .map((w: string) => w.charAt(0).toUpperCase() + w.slice(1))
              .join(' ');
            layer.bindTooltip(
              `<span class="font-sans font-semibold text-xs text-slate-300 tracking-wide select-none drop-shadow-sm">${formattedName}</span>`,
              {
                permanent: true,
                direction: 'center',
                className: 'sab-locality-permanent-label',
              }
            );
          }
        },
      }).addTo(map);

      localidadesLayerRef.current = geoLayer;
    }
  }, [localidadesGeoJson, showLocalidades, currentBasemap]);

  // Official IDIGER Leaflet Bounds from inicio.html (main2.js: boundsRadar_IDIGER)
  const IDIGER_RADAR_BOUNDS: L.LatLngBoundsExpression = [
    [4.137996, -74.652930], // south, west
    [5.2123413, -73.575005], // north, east
  ];

  // Fetch Radar Animation Frames list from IDIGER feed
  useEffect(() => {
    let isCancelled = false;

    fetchRadarFrames()
      .then((frames) => ({ frames }))
      .then((data) => {
        if (isCancelled || !data?.frames?.length) return;
        setRadarFrames(data.frames);

        // Preload all 2310x2310 frame images in browser memory for instantaneous flicker-free playback
        data.frames.forEach((f: RadarFrame) => {
          const preImg = new Image();
          preImg.src = f.url;
        });

        // Default to latest frame
        setActiveFrameIndex(data.frames.length - 1);
        const latest = data.frames[data.frames.length - 1];
        if (latest?.label) {
          setRadarScanTime(latest.label);
        }
      })
      .catch((err) => console.warn('Could not load radar frames:', err));

    return () => {
      isCancelled = true;
    };
  }, [radarNonce]);

  // Radar Animation Loop Timer
  useEffect(() => {
    if (!isPlayingRadar || radarFrames.length <= 1) return;

    const intervalMs = Math.round(750 / playbackSpeed);
    const interval = setInterval(() => {
      setActiveFrameIndex((prevIndex) => (prevIndex + 1) % radarFrames.length);
    }, intervalMs);

    return () => clearInterval(interval);
  }, [isPlayingRadar, radarFrames.length, playbackSpeed]);

  // Radar Leaflet Overlay Sync (active in Lluvias, currentSensorType === 5)
  useEffect(() => {
    const map = mapInstanceRef.current;
    if (!map) return;

    if (!showRadar || currentSensorType !== 5) {
      if (radarOverlayRef.current) {
        map.removeLayer(radarOverlayRef.current);
        radarOverlayRef.current = null;
      }
      return;
    }

    const currentUrl =
      radarFrames.length > 0 && radarFrames[activeFrameIndex]
        ? radarFrames[activeFrameIndex].url
        : BUNDLED_RADAR_URL;

    if (radarOverlayRef.current) {
      radarOverlayRef.current.setUrl(currentUrl);
      radarOverlayRef.current.setOpacity(radarOpacity);
      radarOverlayRef.current.setBounds(L.latLngBounds(IDIGER_RADAR_BOUNDS));
    } else {
      const radarLayer = L.imageOverlay(currentUrl, IDIGER_RADAR_BOUNDS, {
        opacity: radarOpacity,
        interactive: false,
        zIndex: 400,
        className: 'sab-radar-overlay',
      }).addTo(map);

      radarOverlayRef.current = radarLayer;
    }
  }, [showRadar, radarOpacity, currentSensorType, radarFrames, activeFrameIndex, radarNonce]);

  // Update Station Markers
  useEffect(() => {
    const map = mapInstanceRef.current;
    const markersGroup = markersGroupRef.current;
    if (!map || !markersGroup) return;

    markersGroup.clearLayers();
    markerByStationIdRef.current.clear();

    stations.forEach((station) => {
      if (station.LATITUD == null || station.LONGITUD == null) return;

      const { date, time } = formatReadingDateTime(station.FECHALECTURA);

      let customIcon: L.DivIcon | L.Icon;

      if (currentSensorType === 1) {
        // --- TEMPERATURA ---
        const temp = station.VALORLECTURA != null ? Number(station.VALORLECTURA) : null;
        const tempCategory = classifyTemperature(temp);

        customIcon = L.divIcon({
          className: 'sab-station-temp-marker',
          html: `
            <div class="flex items-center gap-1 select-none pointer-events-auto group cursor-pointer">
              <img src="${tempCategory.iconSrc}" style="width: 18px; height: 18px; min-width: 18px; min-height: 18px;" class="shrink-0 drop-shadow-sm group-hover:scale-125 transition-transform" alt="" />
              <span class="sab-value-chip">
                ${temp != null && !isNaN(temp) ? temp.toFixed(1) : '--'} °C
              </span>
            </div>
          `,
          iconSize: [64, 24],
          iconAnchor: TRIANGLE_ANCHOR,
          popupAnchor: [0, -TRIANGLE_ANCHOR[1]],
        });
      } else if (currentSensorType === 2) {
        // --- HUMEDAD RELATIVA (%) (Sensor 2) ---
        const hum = station.VALORLECTURA != null ? Number(station.VALORLECTURA) : 0;
        const humCat = classifyHumidity(hum);

        customIcon = L.divIcon({
          className: 'sab-station-humidity-marker',
          html: `
            <div class="flex items-center gap-1 select-none pointer-events-auto group cursor-pointer">
              <img src="${humCat.iconSrc}" style="width: 18px; height: 18px; min-width: 18px; min-height: 18px;" class="shrink-0 drop-shadow-sm group-hover:scale-125 transition-transform" alt="" />
              <span class="sab-value-chip">
                ${Math.round(hum)}%
              </span>
            </div>
          `,
          iconSize: [60, 24],
          iconAnchor: TRIANGLE_ANCHOR,
          popupAnchor: [0, -TRIANGLE_ANCHOR[1]],
        });
      } else {
        // --- LLUVIAS (PLUVIÓMETROS) (Sensor 5 - Default) ---
        const rainVal = Number(station.ACUMULADODIA) || 0;
        const isRaining = isCurrentlyRaining(station);
        const category = classifyRainfall(rainVal);

        customIcon = L.icon({
          iconUrl: category.iconSrc,
          iconSize: [18, 18],
          iconAnchor: TRIANGLE_ANCHOR,
          popupAnchor: [0, -TRIANGLE_ANCHOR[1]],
          // Only the hover's scale is animated: Leaflet places a marker with its transform, and a transition on that
          // made the triangles trail the map while it moved and zoomed.
          className: isRaining
            ? 'transition-[scale] hover:scale-125 drop-shadow-sm animate-blink'
            : 'transition-[scale] hover:scale-125 drop-shadow-sm',
        });
      }

      const marker = L.marker([station.LATITUD, station.LONGITUD], {
        icon: customIcon,
        title: station.ESTACION || 'Estación',
        riseOnHover: true,
      });

      // Hover Tooltip
      const valDisplay =
        currentSensorType === 1
          ? `${(Number(station.VALORLECTURA) || 0).toFixed(1)} °C`
          : currentSensorType === 2
          ? `${station.VALORLECTURA ?? 0} %`
          : `Acumulado: ${station.ACUMULADODIA ?? 0} mm`;

      marker.bindTooltip(
        `<div class="sab-tip">
          <b>${station.ESTACION}</b>
          <div>${station.LOCALIDAD} · ${time}</div>
          <div class="v">${valDisplay}</div>
        </div>`,
        { direction: 'top', offset: [0, -TRIANGLE_ANCHOR[1]], opacity: 0.95 }
      );

      // Click on station directly opens the station summary modal (no duplicate popup balloon)
      marker.on('click', () => {
        try {
          marker.closeTooltip();
        } catch {}
        onSelectStation(station);
        onOpenStationHistory(station);
      });

      marker.addTo(markersGroup);
      markerByStationIdRef.current.set(station.IDSENSOR, marker);
    });
  }, [stations, currentSensorType, onSelectStation, onOpenStationHistory]);

  // Focus station when selectedStation changes (preserving current zoom, no unwanted zoom in)
  useEffect(() => {
    if (!selectedStation || !mapInstanceRef.current) return;
    const marker = markerByStationIdRef.current.get(selectedStation.IDSENSOR);
    if (marker && selectedStation.LATITUD != null && selectedStation.LONGITUD != null) {
      const currentZoom = mapInstanceRef.current.getZoom();
      mapInstanceRef.current.setView([selectedStation.LATITUD, selectedStation.LONGITUD], currentZoom, {
        animate: true,
      });
      if (!marker.isPopupOpen()) {
        marker.openPopup();
      }
    }
  }, [selectedStation]);

  // Reset view to all Bogotá (matching inicio.html)
  const handleResetView = () => {
    if (!mapInstanceRef.current) return;
    mapInstanceRef.current.setView([4.6457, -74.0957], 11, { animate: true });
  };

  return (
    <div className="relative w-full h-full overflow-hidden bg-black">
      {/* Map DOM Element */}
      <div
        ref={mapContainerRef}
        className="w-full h-full z-0 outline-none focus:outline-none focus:ring-0 select-none"
        aria-label="Mapa de Bogotá"
      />
      {/* A faint veil of the stage's haze over the map, under the stations */}

      {/* The map's buttons: a column of round dark glass on the right, lit in the light when on */}
      <div className="absolute top-3 right-[18px] z-20 flex flex-col items-end gap-2.5">
        <button
          type="button"
          onClick={() => {
            setShowBasemapMenu(!showBasemapMenu);
            setShowRadarControls(false);
          }}
          className={`nv-btn nv-rim nv-round ${showBasemapMenu ? 'nv-lit' : ''}`}
          title="Cambiar mapa base"
          aria-label="Cambiar mapa base"
          aria-expanded={showBasemapMenu}
        >
          <Layers />
        </button>

        <button
          type="button"
          onClick={() => handleGetLocation(true)}
          disabled={isLocating}
          className={`nv-btn nv-rim nv-round ${hasLocation && !isLocating ? 'nv-lit' : ''}`}
          title="Mi ubicación GPS actual"
          aria-label="Obtener mi ubicación GPS"
        >
          {isLocating ? <Loader2 className="animate-spin" /> : hasLocation ? <LocateFixed /> : <Locate />}
        </button>

        <button
          type="button"
          onClick={handleResetView}
          className="nv-btn nv-rim nv-round"
          title="Centrar en Bogotá"
          aria-label="Centrar en Bogotá"
        >
          <Compass />
        </button>

        <button
          type="button"
          onClick={() => {
            setShowRadarControls(!showRadarControls);
            setShowBasemapMenu(false);
          }}
          className={`nv-btn nv-rim nv-round ${showRadarControls ? 'nv-lit' : ''}`}
          title="Ajustes de Radar Meteorológico"
          aria-label="Ajustes del radar"
          aria-expanded={showRadarControls}
        >
          <Sliders />
        </button>
      </div>

      {/* The panels open beside the buttons, as glass */}
      <div className="absolute top-3 right-[74px] left-[18px] z-40 flex flex-col items-end gap-2.5 pointer-events-none">
        {/* Can't find you: needs a look */}
        {locationError && (
          <div className="nv-card nv-small pointer-events-auto max-w-xs px-4 py-3 flex items-center gap-3 animate-fade-in">
            <span className="nv-dot nv-attention" />
            <span className="text-[11px] leading-snug text-[var(--text-soft)]">{locationError}</span>
          </div>
        )}

        {showBasemapMenu && (
          <div className="nv-card nv-dialog pointer-events-auto w-full max-w-[290px] px-3 pt-4 pb-3 animate-fade-in">
            <p className="nv-section px-1 pb-3">Mapa</p>
            <Segmented
              small
              label="Mapa base"
              value={currentBasemap}
              onChange={(v) => setCurrentBasemap(v)}
              options={Object.entries(BASEMAP_TILES).map(([key, config]) => ({
                value: key as keyof typeof BASEMAP_TILES,
                label: key === 'satellite' ? 'Satélite' : config.name,
              }))}
            />
            <p className="nv-hint px-1 pt-2.5">Oscuro deja ver mejor las estaciones y el radar.</p>
          </div>
        )}

        {showRadarControls && (
          <div className="nv-card nv-dialog pointer-events-auto w-full max-w-[290px] pt-4 pb-3 text-[var(--text-soft)] animate-fade-in">
            <div className="flex items-center justify-between px-4 pb-3">
              <p className="nv-section">Radar IDIGER</p>
              <button
                type="button"
                onClick={() => setShowRadarControls(false)}
                className="text-[var(--off)] hover:text-[var(--on)] cursor-pointer -m-1 p-1"
                aria-label="Cerrar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-4">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[12.5px] text-[var(--text)]">Reflectividad</span>
                <Segmented
                  small
                  className="w-[120px] shrink-0"
                  label="Reflectividad del radar"
                  value={showRadar ? 'on' : 'off'}
                  onChange={(v) => onToggleRadar(v === 'on')}
                  options={[
                    { value: 'off', label: 'No' },
                    { value: 'on', label: 'Sí' },
                  ]}
                />
              </div>

              {showRadar && (
                <div className="pt-3">
                  <div className="flex justify-between text-[10.5px] text-[var(--muted)]">
                    <span>Opacidad de la nube</span>
                    <span className="text-[var(--text)]">{Math.round(radarOpacity * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min="0.1"
                    max="1.0"
                    step="0.05"
                    value={radarOpacity}
                    onChange={(e) => onChangeRadarOpacity(parseFloat(e.target.value))}
                    className="nv-slider mt-1"
                    style={{ '--fill': `${((radarOpacity - 0.1) / 0.9) * 100}%` } as React.CSSProperties}
                    aria-label="Opacidad de la nube"
                  />
                </div>
              )}

              <div className="flex items-center justify-between gap-3 pt-3">
                <span className="text-[12.5px] text-[var(--text)]">Localidades</span>
                <Segmented
                  small
                  className="w-[120px] shrink-0"
                  label="Polígonos de localidades"
                  value={showLocalidades ? 'on' : 'off'}
                  onChange={(v) => setShowLocalidades(v === 'on')}
                  options={[
                    { value: 'off', label: 'No' },
                    { value: 'on', label: 'Sí' },
                  ]}
                />
              </div>
            </div>

            <div className="mx-4 mt-4 h-[0.7px] bg-[rgb(var(--ice-rgb)/0.07)]" />

            <div className="flex items-center gap-3 px-4 pt-3">
              <span className="nv-dot" />
              <span className="flex-1 min-w-0">
                <span className="block text-[12px] text-[var(--text)]">En vivo, cada 45 s</span>
                {radarScanTime && (
                  <span className="block text-[10px] text-[var(--muted)] mt-0.5">Último escaneo {radarScanTime}</span>
                )}
              </span>
              {onRefreshRadar && (
                <button
                  type="button"
                  onClick={() => {
                    setIsRadarRefreshing(true);
                    onRefreshRadar();
                    setTimeout(() => setIsRadarRefreshing(false), 1200);
                  }}
                  className="nv-btn nv-rim nv-small"
                  title="Refrescar capa de radar ahora"
                >
                  <RefreshCw className={`!w-3.5 !h-3.5 ${isRadarRefreshing ? 'animate-spin' : ''}`} />
                  Actualizar
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowRadarScale(!showRadarScale)}
              className="w-full flex items-center justify-between px-4 pt-3.5 text-[11px] text-[var(--muted)] hover:text-[var(--on)] cursor-pointer"
              aria-expanded={showRadarScale}
            >
              <span>Escala de reflectividad (dBZ)</span>
              {showRadarScale ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
            </button>
            {showRadarScale && (
              <div className="mx-4 mt-2.5 p-2 rounded-xl bg-black/60 shadow-[inset_0_0_0_1px_rgb(var(--ice-rgb)/0.1)] flex justify-center">
                <img
                  src="/sab-assets/barraRadar.png"
                  alt="Escala de reflectividad radar IDIGER (dBZ)"
                  className="max-h-48 object-contain"
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* The radar's time: live, or the last hours playing */}
      {showRadar && currentSensorType === 5 && radarFrames.length > 0 && (
        <div className="absolute top-3 left-[18px] z-10 w-[200px]">
          <Segmented
            label="Radar"
            value={isLiveMode ? 'live' : 'loop'}
            onChange={(v) => {
              if (v === 'live') {
                setIsLiveMode(true);
                setIsPlayingRadar(false);
                setActiveFrameIndex(radarFrames.length - 1);
              } else if (isLiveMode) {
                setIsLiveMode(false);
                setIsPlayingRadar(true);
                faces.flash('focused', 1400);
              } else {
                setIsPlayingRadar(!isPlayingRadar);
              }
            }}
            options={[
              {
                value: 'live',
                icon: <Radio />,
                label: radarFrames[radarFrames.length - 1]?.timeStr || radarScanTime || '--:--',
                title: 'En vivo',
              },
              {
                value: 'loop',
                icon: isPlayingRadar ? <Pause /> : <Play />,
                label: radarFrames[activeFrameIndex]?.timeStr || '--:--',
                title: 'Animado (2×)',
              },
            ]}
          />
        </div>
      )}
    </div>
  );
};
