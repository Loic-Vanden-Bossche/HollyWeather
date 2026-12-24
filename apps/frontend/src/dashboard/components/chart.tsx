import { useEffect, useRef, useState } from "react";
import { init, use, graphic, type ECharts } from "echarts/core";
import { LineChart } from "echarts/charts";
import { GridComponent, TooltipComponent } from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import { metrics, type Key, type Point } from "@hollyweather/shared";
import { format, time } from "../metrics";

use([LineChart, GridComponent, TooltipComponent, CanvasRenderer]);

interface Props {
  metric: Key;
  data: Point[];
  duration: number;
  big?: boolean;
  light: boolean;
  animate: boolean;
  color: string;
}

export default function Chart({ metric, data, duration, big, light, animate, color }: Props) {
  const box = useRef<HTMLDivElement>(null);
  const chart = useRef<ECharts | null>(null);
  const [compact, setCompact] = useState(false);
  const { interval, unit, decimals } = metrics[metric];
  const start = data[0]?.[0];
  const last = data.at(-1)?.[0];
  const end = last === start ? start + 1000 : last;
  const count = big && !compact ? 6 : 4;

  useEffect(() => {
    if (!box.current) return;
    const instance = init(box.current, undefined, { renderer: "canvas" });
    chart.current = instance;
    const observer = new ResizeObserver((entries) => {
      setCompact(entries[0].contentRect.width < 460);
      instance.resize();
    });
    observer.observe(box.current);
    return () => {
      observer.disconnect();
      instance.dispose();
      chart.current = null;
    };
  }, []);

  useEffect(() => {
    if (!chart.current) return;
    if (!data.length) {
      chart.current.clear();
      return;
    }
    const label = light ? "#526372" : "#92a0ad";
    const grid = light ? "#d9e1e5" : "#2b343d";
    const chartData: Array<[number, number | null]> = [];
    let low = Infinity;
    let high = -Infinity;
    for (const [at, value] of data) {
      const previous = chartData.at(-1);
      if (previous && interval && at - previous[0] > interval * 3500) {
        chartData.push([previous[0] + 1, null]);
      }
      chartData.push([at, value]);
      low = Math.min(low, value);
      high = Math.max(high, value);
    }
    const pad = Math.max((high - low) * 0.16, 10 ** -decimals);
    const min = interval ? low - pad : 0;
    const max = interval ? high + pad : 1;
    const left = big ? 60 : 5;
    const animation = animate && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const accent = light ? "color-mix(in srgb," + color + ",black 26%)" : color;
    const stroke = light
      ? color
          .replace("#", "")
          .match(/../g)!
          .reduce(
            (s, c) =>
              s +
              Math.round(parseInt(c, 16) * 0.72)
                .toString(16)
                .padStart(2, "0"),
            "#",
          )
      : color;
    chart.current.setOption({
      animation,
      animationDuration: 850,
      animationEasing: "cubicOut",
      animationDurationUpdate: 420,
      animationEasingUpdate: "cubicOut",
      grid: { left, top: 8, right: 9, bottom: 3, outerBoundsMode: "none" },
      xAxis: {
        type: "time",
        min: start,
        max: end,
        show: false,
        boundaryGap: false,
        axisPointer: { show: true, lineStyle: { color: stroke, type: "dashed", opacity: 0.6 } },
      },
      yAxis: {
        type: "value",
        min,
        max,
        interval: interval ? (max - min) / (big ? 5 : 3) : 1,
        splitLine: { show: true, lineStyle: { color: grid, type: [3, 5] } },
        axisLabel: {
          show: !!big,
          color: label,
          fontSize: 11,
          formatter: (v: number) =>
            interval
              ? v.toLocaleString("fr-FR", { maximumFractionDigits: decimals + 1 })
              : v > 0.9
                ? "Oui"
                : v < 0.1
                  ? "Non"
                  : "",
        },
      },
      tooltip: {
        trigger: "axis",
        confine: true,
        transitionDuration: 0.08,
        hideDelay: 70,
        backgroundColor: light ? "#ffffff" : "#1d2730",
        borderColor: grid,
        padding: [6, 10],
        textStyle: { color: light ? "#121a20" : "#f1f5fb", fontSize: 12 },
        formatter: (params: { value: Point }[]) => {
          const point = params[0]?.value;
          if (!point || point[1] == null) return "";
          return (
            time(point[0]) +
            " &nbsp; <b style='color:" +
            accent +
            "'>" +
            format(metric, point[1]) +
            " " +
            unit +
            "</b>"
          );
        },
      },
      series: [
        {
          type: "line",
          id: "readings",
          data: chartData,
          smooth: interval ? 0.31 : false,
          smoothMonotone: "x",
          step: interval ? false : "end",
          sampling: "lttb",
          showSymbol: data.length === 1,
          symbol: "circle",
          symbolSize: 6,
          itemStyle: { color: stroke },
          lineStyle: { width: big ? 2.7 : 2.25, color: stroke, cap: "round" },
          areaStyle: {
            origin: "start",
            opacity: 1,
            color: new graphic.LinearGradient(0, 0, 0, 1, [
              { offset: 0, color: color + "47" },
              { offset: 1, color: color + "02" },
            ]),
          },
          emphasis: { disabled: true },
        },
        {
          type: "line",
          id: "live",
          data: [data.at(-1)],
          symbol: "circle",
          symbolSize: 7,
          itemStyle: { color: stroke, borderColor: color + "33", borderWidth: 6 },
          clip: false,
          silent: true,
          tooltip: { show: false },
          z: 5,
        },
      ],
    });
  }, [data, metric, light, animate, big, color, start, end, interval, unit, decimals]);

  return (
    <div
      className={"plot" + (big ? " large" : "")}
      role="img"
      aria-label={"Évolution de " + metrics[metric].label + " sur " + data.length + " relevés"}
    >
      <div ref={box} className="canvas" />
      {data.length < 2 ? (
        <span className="pending">
          {data.length
            ? "Un relevé sur cette période"
            : interval
              ? "En attente de mesures"
              : "Aucun changement enregistré sur cette période"}
        </span>
      ) : (
        <div className="ticks">
          {Array.from({ length: count }, (_, i) => (
            <span key={i}>
              {time(start + ((end! - start) * i) / (count - 1), duration <= 60000 || end! - start < 180000)}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
