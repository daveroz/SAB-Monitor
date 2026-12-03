import React, { useState } from 'react';
import { ChevronDown, ChevronUp, Check, RotateCcw, Thermometer, CloudRain, Droplets } from 'lucide-react';
import {
  SABStats,
  RainCategoryKey,
  TempCategoryKey,
  HumidityCategoryKey,
  HUMIDITY_CATEGORIES,
} from '../utils/sabLogic';
import { SensorTypeId } from '../types/sab';

interface StationLegendTableProps {
  currentSensorType: SensorTypeId;
  stats: SABStats;
  selectedCategory: string;
  onSelectCategory: (categoryKey: string) => void;
  onlyRaining: boolean;
  onToggleOnlyRaining: () => void;
  onResetFilters: () => void;
}

export const StationLegendTable: React.FC<StationLegendTableProps> = ({
  currentSensorType,
  stats,
  selectedCategory,
  onSelectCategory,
  onlyRaining,
  onToggleOnlyRaining,
  onResetFilters,
}) => {
  // Minimized by default per user request
  const [isCollapsed, setIsCollapsed] = useState(true);

  // Rain Categories (Sensor 5)
  const rainCategories: Array<{
    key: RainCategoryKey;
    label: string;
    sublabel: string;
    icon: string;
    count: number;
    color: string;
  }> = [
    {
      key: 'none',
      label: 'Sin Lluvias',
      sublabel: '(0.0 mm)',
      icon: '/sab-assets/TrianguloGris.png',
      count: stats.noneCount,
      color: '#6b7280',
    },
    {
      key: 'low',
      label: 'Acumulados Bajos',
      sublabel: '(0.1 mm - 10 mm)',
      icon: '/sab-assets/TrianguloAzul.png',
      count: stats.lowCount,
      color: '#2563eb',
    },
    {
      key: 'moderate',
      label: 'Acumulados Moderados',
      sublabel: '(10.1 mm - 30 mm)',
      icon: '/sab-assets/TrianguloVerde.png',
      count: stats.moderateCount,
      color: '#16a34a',
    },
    {
      key: 'high',
      label: 'Acumulados Altos',
      sublabel: '(30.1 mm - 50 mm)',
      icon: '/sab-assets/TrianguloNaranja.png',
      count: stats.highCount,
      color: '#ea580c',
    },
    {
      key: 'very_high',
      label: 'Acumulados Muy Altos',
      sublabel: '(> 50.1 mm)',
      icon: '/sab-assets/TrainguloMorado.png',
      count: stats.veryHighCount,
      color: '#7c3aed',
    },
  ];

  // Temperature Categories (Sensor 1)
  const tempCategories: Array<{
    key: TempCategoryKey;
    label: string;
    range: string;
    icon: string;
    count: number;
    color: string;
  }> = [
    { key: 't1', label: 'Helada / Muy Frío', range: '-2°C - 2°C', icon: '/sab-assets/11.png', count: stats.tempCategoryCounts?.t1 || 0, color: '#1e3a8a' },
    { key: 't2', label: 'Frío Intenso', range: '2.1°C - 6°C', icon: '/sab-assets/12.png', count: stats.tempCategoryCounts?.t2 || 0, color: '#2563eb' },
    { key: 't3', label: 'Frío Moderado', range: '6.1°C - 10°C', icon: '/sab-assets/13.png', count: stats.tempCategoryCounts?.t3 || 0, color: '#0284c7' },
    { key: 't4', label: 'Templado Frío', range: '10.1°C - 14°C', icon: '/sab-assets/14.png', count: stats.tempCategoryCounts?.t4 || 0, color: '#0d9488' },
    { key: 't5', label: 'Templado', range: '14.1°C - 18°C', icon: '/sab-assets/15.png', count: stats.tempCategoryCounts?.t5 || 0, color: '#16a34a' },
    { key: 't6', label: 'Cálido', range: '18.1°C - 22°C', icon: '/sab-assets/16.png', count: stats.tempCategoryCounts?.t6 || 0, color: '#ea580c' },
    { key: 't7', label: 'Muy Cálido', range: '22.1°C - 26°C+', icon: '/sab-assets/17.png', count: stats.tempCategoryCounts?.t7 || 0, color: '#dc2626' },
  ];

  // Humidity Categories (Sensor 2)
  const humidityCategories: Array<{
    key: HumidityCategoryKey;
    label: string;
    range: string;
    icon: string;
    count: number;
    color: string;
  }> = [
    { key: 'h1', label: HUMIDITY_CATEGORIES.h1.label, range: HUMIDITY_CATEGORIES.h1.rangeLabel, icon: HUMIDITY_CATEGORIES.h1.iconSrc, count: stats.humidityCategoryCounts?.h1 || 0, color: '#ea580c' },
    { key: 'h2', label: HUMIDITY_CATEGORIES.h2.label, range: HUMIDITY_CATEGORIES.h2.rangeLabel, icon: HUMIDITY_CATEGORIES.h2.iconSrc, count: stats.humidityCategoryCounts?.h2 || 0, color: '#16a34a' },
    { key: 'h3', label: HUMIDITY_CATEGORIES.h3.label, range: HUMIDITY_CATEGORIES.h3.rangeLabel, icon: HUMIDITY_CATEGORIES.h3.iconSrc, count: stats.humidityCategoryCounts?.h3 || 0, color: '#2563eb' },
    { key: 'h4', label: HUMIDITY_CATEGORIES.h4.label, range: HUMIDITY_CATEGORIES.h4.rangeLabel, icon: HUMIDITY_CATEGORIES.h4.iconSrc, count: stats.humidityCategoryCounts?.h4 || 0, color: '#7c3aed' },
  ];

  const hasFilterActive = selectedCategory !== 'ALL' || (currentSensorType === 5 && onlyRaining);

  const HeadIcon = currentSensorType === 1 ? Thermometer : currentSensorType === 2 ? Droplets : CloudRain;
  const sublabel =
    currentSensorType === 1
      ? 'Temperatura en °C'
      : currentSensorType === 2
      ? 'Humedad relativa en %'
      : 'Lluvia acumulada desde las 00:00, en mm';

  /** A range as a row of the list: its official symbol, its name and range, how many stations; tap to filter. */
  const rangeRow = (key: string, icon: string, name: string, detail: string, count: number) => {
    const chosen = selectedCategory === key;
    return (
      <button
        key={key}
        type="button"
        className={`nv-row ${chosen ? 'nv-chosen' : ''}`}
        aria-pressed={chosen}
        onClick={() => onSelectCategory(chosen ? 'ALL' : key)}
      >
        <img src={icon} alt="" className="w-[18px] h-[18px] object-contain shrink-0" />
        <span className="nv-words">
          <span className="nv-name block">{name}</span>
          <span className="nv-detail block">{detail}</span>
        </span>
        <span className={`nv-value ${count === 0 ? '!text-[var(--dim)]' : ''}`}>{count}</span>
        {chosen && <Check className="w-[18px] h-[18px] text-[var(--light-key)] shrink-0" />}
      </button>
    );
  };

  /** Lowest, average and highest, the figures in silver. */
  const extremes = (unit: string, min: React.ReactNode, avg: React.ReactNode, max: React.ReactNode, minAt?: string, maxAt?: string) => (
    <div className="grid grid-cols-3 px-4 pt-1 pb-3">
      {[
        ['Mínima', min, minAt || 'Bogotá'],
        ['Promedio', avg, 'Distrito Capital'],
        ['Máxima', max, maxAt || 'Bogotá'],
      ].map(([label, value, where], i) => (
        <div key={i} className={`min-w-0 ${i === 1 ? 'text-center' : i === 2 ? 'text-right' : ''}`}>
          <div className="nv-label">{label}</div>
          <div className="nv-chrome text-[26px] mt-2">
            {value}
            <span className="text-[15px] align-top ml-0.5">{unit}</span>
          </div>
          <div className="nv-hint truncate mt-1">{where}</div>
        </div>
      ))}
    </div>
  );

  return (
    <div className="nv-card nv-small select-none overflow-hidden">
      {/* The head: tap to open or close the legend */}
      <button
        type="button"
        onClick={() => setIsCollapsed(!isCollapsed)}
        className="nv-row !py-2.5"
        title={isCollapsed ? 'Expandir leyenda' : 'Colapsar leyenda'}
        aria-expanded={!isCollapsed}
      >
        <span className="nv-disc !w-9 !h-9">
          <HeadIcon className="!w-[18px] !h-[18px]" />
        </span>
        <span className="nv-words">
          <span className="nv-name block">{stats.totalStations} estaciones</span>
          <span className="nv-detail block truncate">{sublabel}</span>
        </span>
        {hasFilterActive && <span className="nv-chip !min-h-[24px] !px-2.5 !text-[10px]">Filtro</span>}
        {isCollapsed ? <ChevronUp className="!text-[var(--off)]" /> : <ChevronDown className="!text-[var(--off)]" />}
      </button>

      {!isCollapsed && (
        <div className="max-h-[58vh] overflow-y-auto pb-3 nv-page-in">
          <div className="mx-4 h-[0.7px] bg-[rgb(var(--ice-rgb)/0.07)]" />

          {currentSensorType === 1 && (
            <>
              <p className="nv-section px-4 pt-4 pb-3">Hoy en Bogotá</p>
              {extremes('°', stats.minTemp, stats.averageTemp, stats.maxTemp, stats.minTempStation?.LOCALIDAD, stats.maxTempStation?.LOCALIDAD)}
              <p className="nv-section px-4 pt-3 pb-1">Rangos</p>
              {tempCategories.map((c) => rangeRow(c.key, c.icon, c.range, c.label, c.count))}
            </>
          )}

          {currentSensorType === 2 && (
            <>
              <p className="nv-section px-4 pt-4 pb-3">Hoy en Bogotá</p>
              {extremes('%', stats.minHumidity, stats.averageHumidity, stats.maxHumidity, stats.minHumidityStation?.LOCALIDAD, stats.maxHumidityStation?.LOCALIDAD)}
              <p className="nv-section px-4 pt-3 pb-1">Rangos</p>
              {humidityCategories.map((c) => rangeRow(c.key, c.icon, c.range, c.label, c.count))}
            </>
          )}

          {currentSensorType === 5 && (
            <>
              <p className="nv-section px-4 pt-4 pb-1">Ahora</p>
              <button
                type="button"
                onClick={onToggleOnlyRaining}
                className={`nv-row ${onlyRaining ? 'nv-chosen' : ''}`}
                aria-pressed={onlyRaining}
              >
                <img
                  src="/sab-assets/TrianguloAzul.png"
                  alt=""
                  className={`w-[18px] h-[18px] shrink-0 ${stats.activeRainingCount > 0 ? 'animate-blink' : ''}`}
                />
                <span className="nv-words">
                  <span className="nv-name block">Lloviendo ahora</span>
                  <span className="nv-detail block">
                    {stats.activeRainingCount > 0
                      ? `${stats.activeRainingCount} registrando lluvia en este momento`
                      : 'Ninguna estación registra lluvia en este minuto'}
                  </span>
                </span>
                <span className="nv-value">{stats.activeRainingCount}</span>
                <span className={`nv-dot ${stats.activeRainingCount > 0 ? 'nv-attention' : ''}`} />
                {onlyRaining && <Check className="w-[18px] h-[18px] text-[var(--light-key)] shrink-0" />}
              </button>
              <p className="nv-section px-4 pt-4 pb-1">Acumulado de hoy</p>
              {rainCategories.map((c) => rangeRow(c.key, c.icon, c.label, c.sublabel.replace(/[()]/g, ''), c.count))}
            </>
          )}

          {hasFilterActive && (
            <div className="px-4 pt-3">
              <button type="button" onClick={onResetFilters} className="nv-btn nv-rim nv-small w-full">
                <RotateCcw className="!w-4 !h-4" />
                Quitar filtros
              </button>
            </div>
          )}
          <p className="nv-hint px-4 pt-3">Toca un rango para ver solo esas estaciones en el mapa.</p>
        </div>
      )}
    </div>
  );
};
