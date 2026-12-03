import React from 'react';
import { X, Clock, CloudRain, Mountain, Cpu, Thermometer, Droplets, MapPin } from 'lucide-react';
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

  /** The reading, big and in silver, with what it means under it. */
  const figure = (label: string, value: React.ReactNode, unit: string, detail: React.ReactNode, align = '') => (
    <div className={`min-w-0 ${align}`}>
      <div className="nv-label">{label}</div>
      <div className="mt-3 flex items-baseline gap-1.5 justify-[inherit]">
        <span className="nv-chrome text-[46px] tracking-[-0.01em]">{value}</span>
        <span className="text-[15px] text-[var(--muted)]">{unit}</span>
      </div>
      <div className="nv-sub mt-2">{detail}</div>
    </div>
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
            <h2 className="nv-title !text-[15px] !leading-tight">{stationName}</h2>
            <p className="nv-sub truncate">
              {localidad} · IDIGER {stationId}
            </p>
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

        {/* The reading */}
        <div className="px-[18px] pt-7">
          {isRain ? (
            <div className="grid grid-cols-2 gap-4">
              {figure('Hoy', station.ACUMULADODIA ?? 0, 'mm', rainCategory.label)}
              {figure('Ahora', station.VALORLECTURA ?? 0, 'mm', rainingNow ? 'Lloviendo' : 'Sin lluvia')}
            </div>
          ) : isTemp ? (
            figure(
              'Temperatura',
              station.VALORLECTURA != null ? Number(station.VALORLECTURA).toFixed(1) : '--',
              '°C',
              `${tempCategory.label} · ${tempCategory.rangeLabel}`
            )
          ) : (
            figure(
              'Humedad relativa',
              Math.round(Number(station.VALORLECTURA ?? station.HUMEDAD ?? 0)),
              '%',
              `${humCategory.label} · ${humCategory.rangeLabel}`
            )
          )}
          <div className="flex items-center gap-2.5 mt-5 text-[11px] text-[var(--text-soft)]">
            <span className={`nv-dot ${isRain && rainingNow ? 'nv-attention' : ''}`} />
            <span>
              {isRain && rainingNow ? 'Está lloviendo en esta estación' : 'En línea'} · {time}
            </span>
          </div>
        </div>

        {/* The station */}
        <p className="nv-section px-[22px] pt-7 pb-2">Estación</p>
        <div className="mx-[10px] rounded-2xl bg-black/25 shadow-[inset_0_0_0_0.8px_rgb(var(--ice-rgb)/0.07)]">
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
