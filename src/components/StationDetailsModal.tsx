import React, { useLayoutEffect, useRef } from 'react';
import { X, Clock, CloudRain, Mountain, Cpu, Thermometer, Droplets, MapPin } from 'lucide-react';
import { Station, SensorTypeId } from '../types/sab';
import {
  formatReadingDateTime,
  classifyRainfall,
  classifyTemperature,
  classifyHumidity,
  isCurrentlyRaining,
} from '../utils/sabLogic';
import { Readout } from '../nova/Readout';
import { Motion, touchedAt } from '../nova/kit';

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
  const display = useRef<HTMLDivElement>(null);
  const shown = station ? `${station.IDESTACION || station.IDSENSOR}:${currentSensorType}` : '';
  // The display starts up when a station's card opens, timed from the tap that opened it.
  useLayoutEffect(() => {
    const el = display.current;
    const total = el?.querySelector<HTMLElement>('.display-total');
    if (!el || !total || !total.dataset.n) return;
    const places = Number(total.dataset.places || 0);
    Motion.at(touchedAt(), () => Motion.boot(el, (n) => n.toFixed(places)));
  }, [shown]);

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

  /** The reading as the driver display: the figure counts up, what it's read against in the four readouts. */
  const reading = (label: string, value: number | null, places: number, unit: string, readouts: [React.ReactNode, React.ReactNode][]) => {
    const text = value == null || !isFinite(value) ? '--' : value.toFixed(places);
    return (
      <div className="display" ref={display}>
        <div className="ro-row top">
          <Readout name={readouts[0][0]} value={readouts[0][1]} side="l" />
          <Readout name={readouts[1][0]} value={readouts[1][1]} side="r" />
        </div>
        <div className="display-lbl">{label}</div>
        <div
          className="display-total"
          data-n={value == null || !isFinite(value) ? undefined : value}
          data-places={places}
          style={{ '--len': Math.max(4, text.length) } as React.CSSProperties}
        >
          {text}
        </div>
        <div className="display-unit">
          <span className="line a" />
          <span className="unit">{unit}</span>
          <span className="line b" />
        </div>
        <div className="ro-row bottom">
          <Readout name={readouts[2][0]} value={readouts[2][1]} side="l" />
          <Readout name={readouts[3][0]} value={readouts[3][1]} side="r" />
        </div>
      </div>
    );
  };
  const num = (v: unknown) => (v == null || v === '' ? null : Number(v));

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

        {/* The reading */}
        <div className="px-[18px] pt-5">
          {isRain
            ? reading('Lluvia hoy', num(station.ACUMULADODIA ?? 0), 1, 'mm', [
                ['Ahora', `${Number(station.VALORLECTURA ?? 0).toFixed(1)} mm`],
                ['Estado', rainingNow ? 'Lloviendo' : 'Sin lluvia'],
                ['Categoría', rainCategory.label],
                ['Reporte', time],
              ])
            : isTemp
              ? reading('Temperatura', num(station.VALORLECTURA), 1, '°C', [
                  ['Categoría', tempCategory.label],
                  ['Rango', tempCategory.rangeLabel],
                  ['Altitud', `${altitud} m`],
                  ['Reporte', time],
                ])
              : reading('Humedad relativa', num(station.VALORLECTURA ?? station.HUMEDAD ?? 0), 0, '%', [
                  ['Categoría', humCategory.label],
                  ['Rango', humCategory.rangeLabel],
                  ['Altitud', `${altitud} m`],
                  ['Reporte', time],
                ])}
          <div className="flex items-center gap-2.5 mt-4 text-[12px] text-[var(--text-soft)]">
            <span className={`nv-dot ${isRain && rainingNow ? 'nv-attention' : ''}`} />
            <span>
              {isRain && rainingNow ? 'Está lloviendo en esta estación' : 'En línea'} · {date} {time}
            </span>
          </div>
        </div>

        {/* The station */}
        <p className="nv-section px-[22px] pt-7 pb-2">Estación</p>
        <div className="mx-[10px] bg-black shadow-[inset_0_0_0_1px_var(--div)]">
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
