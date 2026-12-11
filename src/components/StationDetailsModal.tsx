import React from 'react';
import { X, Clock, CloudRain, Mountain, Cpu, Thermometer, Droplets, Droplet, MapPin, Activity, Gauge } from 'lucide-react';
import { Station, SensorTypeId } from '../types/sab';
import {
  formatReadingDateTime,
  classifyRainfall,
  classifyTemperature,
  classifyHumidity,
  isCurrentlyRaining,
} from '../utils/sabLogic';

interface StationDetailsModalProps {
  station: Station | null;
  currentSensorType?: SensorTypeId;
  onClose: () => void;
}

export const StationDetailsModal: React.FC<StationDetailsModalProps> = ({
  station,
  currentSensorType = 5,
  onClose,
}) => {
  if (!station) return null;

  const { date, time } = formatReadingDateTime(station.FECHALECTURA);

  const isTemp = currentSensorType === 1;
  const isHum = currentSensorType === 2;
  const isRain = !isTemp && !isHum;

  const rainingNow = isCurrentlyRaining(station);
  const rainCategory = classifyRainfall(station.ACUMULADODIA);
  const tempCategory = classifyTemperature(Number(station.VALORLECTURA));
  const humCategory = classifyHumidity(Number(station.VALORLECTURA ?? station.HUMEDAD));

  const stationId = station.IDESTACION || station.IDSENSOR;
  const stationName = station.ESTACION || `Estación ${stationId}`;
  const localidad = station.LOCALIDAD || 'Bogotá D.C.';
  const lat = station.LATITUD != null ? Number(station.LATITUD).toFixed(5) : '--';
  const lng = station.LONGITUD != null ? Number(station.LONGITUD).toFixed(5) : '--';
  const altitud = station.ALTITUD || '2600';
  const tecnologia = station.TIPOTECNOLOGIA || 'Campbell Scientific';
  const tipoSensor = station.TIPOSENSOR || 'IDIGER';

  const HeadIcon = isRain ? CloudRain : isTemp ? Thermometer : Droplets;

  const num = (v: unknown) => (v == null || v === '' ? null : Number(v));
  /** A reading with its unit, or "--" when there is none. */
  const reading = (v: number | null, places: number, unit: string) => (v == null || !isFinite(v) ? '--' : `${v.toFixed(places)} ${unit}`);
  /** The station's state: a square dot (clay while it rains, sage otherwise) and its word. */
  const state = (word: string, attention: boolean) => (
    <span className="inline-flex items-center gap-2">
      <span className={`nv-dot ${attention ? 'nv-attention' : ''}`} />
      {word}
    </span>
  );

  const row = (Icon: React.ComponentType<{ className?: string }>, name: string, value: React.ReactNode, detail?: string) => (
    <div className="nv-row">
      <Icon />
      <span className="nv-words">
        <span className="nv-name block">{name}</span>
        {detail && <span className="nv-detail block truncate">{detail}</span>}
      </span>
      <span className="nv-value">{value}</span>
    </div>
  );

  return (
    <div
      className="fixed inset-0 z-[1000] flex items-end sm:items-center justify-center p-[18px] bg-black/60 animate-fade-in"
      onClick={onClose}
    >
      <div
        className="nv-card nv-dialog w-full max-w-md max-h-[88vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={stationName}
      >
        {/* The head: what it measures, the station's name and where it is */}
        <div className="flex items-center gap-3.5 px-[18px] pt-[18px]">
          <span className="nv-disc">
            <HeadIcon />
          </span>
          <div className="flex-1 min-w-0">
            <p className="nv-kicker truncate">
              {localidad} · IDIGER {stationId}
            </p>
            <h2 className="nv-title !text-[18px] !leading-tight mt-1.5">{stationName}</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="nv-btn nv-rim nv-round shrink-0"
            title="Cerrar ventana"
            aria-label="Cerrar"
          >
            <X />
          </button>
        </div>

        {/* The station: its reading first (until 3.0.5 a driver display above this list), then the station itself */}
        <p className="nv-section px-[22px] pt-6 pb-2">Estación</p>
        <div className="mx-[10px] bg-black shadow-[inset_0_0_0_1px_var(--div)]">
          {isRain ? (
            <>
              {row(CloudRain, 'Lluvia hoy', reading(num(station.ACUMULADODIA ?? 0), 1, 'mm'), 'Acumulado del día')}
              {row(Droplet, 'Ahora', reading(num(station.VALORLECTURA ?? 0), 1, 'mm'), 'La última lectura')}
              {row(Activity, 'Estado', state(rainingNow ? 'Lloviendo' : 'Sin lluvia', rainingNow), 'En línea')}
              {row(Gauge, 'Categoría', rainCategory.label, rainCategory.rangeLabel)}
            </>
          ) : isTemp ? (
            <>
              {row(Thermometer, 'Temperatura', reading(num(station.VALORLECTURA), 1, '°C'), 'La última lectura')}
              {row(Activity, 'Estado', state('En línea', false))}
              {row(Gauge, 'Categoría', tempCategory.label, tempCategory.rangeLabel)}
            </>
          ) : (
            <>
              {row(Droplets, 'Humedad relativa', reading(num(station.VALORLECTURA ?? station.HUMEDAD ?? 0), 0, '%'), 'La última lectura')}
              {row(Activity, 'Estado', state('En línea', false))}
              {row(Gauge, 'Categoría', humCategory.label, humCategory.rangeLabel)}
            </>
          )}
          {row(Mountain, 'Altitud', `${altitud} msnm`, 'Sabana de Bogotá')}
          {row(MapPin, 'Coordenadas', `${lat}, ${lng}`, 'WGS84')}
          {row(Cpu, 'Tecnología', <span className="block max-w-[150px] truncate">{tecnologia}</span>, `Sensor ${tipoSensor}`)}
          {row(Clock, 'Último reporte', time, date)}
        </div>
        <p className="nv-hint px-[22px] pt-3">
          Estación telemétrica oficial del SAB, el Sistema de Alerta de Bogotá (IDIGER).
        </p>

        <div className="px-[18px] pt-5 pb-[18px]">
          <button type="button" onClick={onClose} className="nv-btn nv-rim w-full">
            Cerrar
          </button>
        </div>
      </div>
    </div>
  );
};
