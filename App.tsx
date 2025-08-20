
import React, { useState, useEffect, useMemo, useCallback } from 'react';
import Papa from 'papaparse';
import { saveAs } from 'file-saver';
import {
  ComposableMap,
  Geographies,
  Geography,
  ZoomableGroup,
} from 'react-simple-maps';
import { scaleQuantile } from 'd3-scale';
import {
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from 'recharts';

// --- TYPE DEFINITIONS ---
interface AquacultureData {
  UF: string;
  Município: string;
  'Corpo Hidrico': string;
  Modalidade: string;
  Situação: string;
  Cessoes: number;
}

type FilterKeys = keyof Omit<AquacultureData, 'Cessoes'>;

interface Filters {
  UF: string;
  Município: string;
  'Corpo Hidrico': string;
  Modalidade: string;
  Situação: string;
}

// --- CONSTANTS ---
const BRAZIL_GEO_URL =
  'https://raw.githubusercontent.com/deldersveld/topojson/master/countries/brazil/brazil-states.json';
const INITIAL_FILTERS: Filters = {
  UF: '',
  Município: '',
  'Corpo Hidrico': '',
  Modalidade: '',
  Situação: '',
};
const PIE_CHART_COLORS = {
    'Ativa': '#34D399',
    'Suspensa': '#FBBF24',
    'Extinta': '#F87171'
};


// --- HELPER COMPONENTS ---
const FilterSelect: React.FC<{
  label: string;
  name: FilterKeys;
  value: string;
  options: string[];
  onChange: (name: FilterKeys, value: string) => void;
}> = ({ label, name, value, options, onChange }) => (
  <div className="mb-4">
    <label htmlFor={name} className="block text-sm font-medium text-gray-300 mb-1">
      {label}
    </label>
    <select
      id={name}
      name={name}
      value={value}
      onChange={(e) => onChange(name, e.target.value)}
      className="w-full bg-gray-700 border border-gray-600 rounded-md shadow-sm py-2 px-3 text-white focus:outline-none focus:ring-2 focus:ring-teal-500"
    >
      <option value="">Todos</option>
      {options.map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  </div>
);


const App: React.FC = () => {
  // --- STATE MANAGEMENT ---
  const [data, setData] = useState<AquacultureData[]>([]);
  const [filters, setFilters] = useState<Filters>(INITIAL_FILTERS);
  const [tooltipContent, setTooltipContent] = useState('');
  const [geoJson, setGeoJson] = useState<any>(null);


  // --- DATA LOADING ---
  useEffect(() => {
    fetch('/dados.csv')
      .then((response) => response.text())
      .then((csvText) => {
        Papa.parse<AquacultureData>(csvText, {
          header: true,
          dynamicTyping: true,
          skipEmptyLines: true,
          complete: (results) => {
             const cleanedData = results.data.filter(row => row.UF && row.Cessoes != null);
             setData(cleanedData);
          },
        });
      });
    
    fetch(BRAZIL_GEO_URL).then(res => res.json()).then(setGeoJson);
  }, []);

  // --- MEMOIZED COMPUTATIONS ---

  const filterOptions = useMemo(() => {
    const options: { [K in FilterKeys]: Set<string> } = {
      UF: new Set(),
      Município: new Set(),
      'Corpo Hidrico': new Set(),
      Modalidade: new Set(),
      Situação: new Set(),
    };
    data.forEach((row) => {
        (Object.keys(options) as FilterKeys[]).forEach(key => {
            if(row[key]) options[key].add(row[key].toString());
        });
    });
    return {
      UF: Array.from(options.UF).sort(),
      Município: Array.from(options.Município).sort(),
      'Corpo Hidrico': Array.from(options['Corpo Hidrico']).sort(),
      Modalidade: Array.from(options.Modalidade).sort(),
      Situação: Array.from(options.Situação).sort(),
    };
  }, [data]);

  const filteredData = useMemo(
    () =>
      data.filter((item) => {
        return (Object.keys(filters) as FilterKeys[]).every((key) => {
          return filters[key] === '' || item[key] === filters[key];
        });
      }),
    [data, filters]
  );
  
  const mapData = useMemo(() => {
    const aggregation = new Map<string, number>();
    data.forEach(item => {
        aggregation.set(item.UF, (aggregation.get(item.UF) || 0) + item.Cessoes);
    });
    return aggregation;
  }, [data]);

  const chartData = useMemo(() => {
    const modalidadeData = filteredData.reduce((acc, cur) => {
        acc[cur.Modalidade] = (acc[cur.Modalidade] || 0) + cur.Cessoes;
        return acc;
    }, {} as Record<string, number>);

    const situacaoData = filteredData.reduce((acc, cur) => {
        acc[cur.Situação] = (acc[cur.Situação] || 0) + 1;
        return acc;
    }, {} as Record<string, number>);

    return {
        bar: Object.entries(modalidadeData).map(([name, value]) => ({ name, cessoes: value })),
        pie: Object.entries(situacaoData).map(([name, value]) => ({ name, value })),
    };
  }, [filteredData]);

  const colorScale = useMemo(() => {
      const cessoesValues = Array.from(mapData.values());
      if (cessoesValues.length === 0) {
        return () => '#556270';
      }
      return scaleQuantile<string>()
        .domain(cessoesValues)
        .range([
            '#a7f3d0', '#6ee7b7', '#34d399', '#10b981', '#059669', '#047857', '#065f46', '#064e3b'
        ]);
  }, [mapData]);

  // --- EVENT HANDLERS ---
  const handleFilterChange = useCallback((name: FilterKeys, value: string) => {
    setFilters((prev) => ({ ...prev, [name]: value }));
  }, []);

  const clearFilters = useCallback(() => {
    setFilters(INITIAL_FILTERS);
  }, []);

  const handleStateClick = useCallback((uf: string) => {
      setFilters(prev => ({ ...INITIAL_FILTERS, UF: prev.UF === uf ? '' : uf }));
  }, []);

  const handleExport = useCallback((format: 'csv' | 'json') => {
    if (filteredData.length === 0) {
      alert("Nenhum dado para exportar com os filtros atuais.");
      return;
    }
    const filename = `dados_aquicultura_filtrados.${format}`;
    let fileContent: string;
    let fileType: string;

    if (format === 'csv') {
      fileContent = Papa.unparse(filteredData);
      fileType = 'text/csv;charset=utf-8;';
    } else {
      fileContent = JSON.stringify(filteredData, null, 2);
      fileType = 'application/json;charset=utf-8;';
    }
    
    const blob = new Blob([fileContent], { type: fileType });
    saveAs(blob, filename);
  }, [filteredData]);
  
  if(!geoJson) {
      return <div className="flex justify-center items-center h-screen bg-gray-900 text-white">Carregando dados...</div>
  }

  // --- RENDER ---
  return (
    <div className="flex flex-col md:flex-row h-screen font-sans bg-gray-800 text-gray-100">
      {/* Sidebar */}
      <aside className="w-full md:w-72 bg-gray-900 p-5 overflow-y-auto flex-shrink-0">
        <h1 className="text-2xl font-bold text-teal-400 mb-6">AquaVis Brasil</h1>
        <div className="space-y-4">
          <FilterSelect label="Estado (UF)" name="UF" value={filters.UF} options={filterOptions.UF} onChange={handleFilterChange}/>
          <FilterSelect label="Município" name="Município" value={filters.Município} options={filterOptions.Município} onChange={handleFilterChange}/>
          <FilterSelect label="Corpo Hídrico" name="Corpo Hidrico" value={filters['Corpo Hidrico']} options={filterOptions['Corpo Hidrico']} onChange={handleFilterChange}/>
          <FilterSelect label="Modalidade" name="Modalidade" value={filters.Modalidade} options={filterOptions.Modalidade} onChange={handleFilterChange}/>
          <FilterSelect label="Situação" name="Situação" value={filters.Situação} options={filterOptions.Situação} onChange={handleFilterChange}/>
        </div>
        <button onClick={clearFilters} className="w-full mt-6 bg-red-600 hover:bg-red-700 text-white font-bold py-2 px-4 rounded transition duration-300">
          Limpar Filtros
        </button>
        <div className="mt-6 border-t border-gray-700 pt-6">
            <h2 className="text-lg font-semibold mb-3 text-teal-400">Exportar Dados</h2>
            <div className="flex space-x-2">
                <button onClick={() => handleExport('csv')} className="flex-1 bg-teal-600 hover:bg-teal-700 text-white font-bold py-2 px-4 rounded transition duration-300">
                  .CSV
                </button>
                <button onClick={() => handleExport('json')} className="flex-1 bg-teal-600 hover:bg-teal-700 text-white font-bold py-2 px-4 rounded transition duration-300">
                  .JSON
                </button>
            </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="flex-1 p-5 overflow-y-auto">
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-5 h-full">
            
            {/* Map */}
            <div className="lg:col-span-3 bg-gray-900 rounded-lg shadow-lg p-4 flex flex-col">
                <h2 className="text-xl font-semibold mb-2 text-teal-400">Cessões de Aquicultura por Estado</h2>
                <div className="flex-grow relative">
                    <ComposableMap 
                        projection="geoMercator" 
                        projectionConfig={{ scale: 650, center: [-54, -15] }}
                        className="w-full h-full"
                        aria-label="Mapa do Brasil com dados de aquicultura"
                    >
                      <ZoomableGroup zoom={1}>
                        <Geographies geography={geoJson}>
                            {({ geographies }) =>
                            geographies.map((geo) => {
                                const uf = geo.properties.sigla;
                                const cessoes = mapData.get(uf) || 0;
                                const isSelected = filters.UF === uf;
                                return (
                                <Geography
                                    key={geo.rsmKey}
                                    geography={geo}
                                    fill={colorScale(cessoes)}
                                    stroke={isSelected ? "#FBBF24" : "#FFF"}
                                    strokeWidth={isSelected ? 2 : 0.5}
                                    onClick={() => handleStateClick(uf)}
                                    onMouseEnter={() => setTooltipContent(`${geo.properties.name}: ${cessoes.toLocaleString('pt-BR')} cessões`)}
                                    onMouseLeave={() => setTooltipContent('')}
                                    style={{
                                        default: { outline: 'none' },
                                        hover: { fill: '#FBBF24', outline: 'none', cursor: 'pointer' },
                                        pressed: { outline: 'none' },
                                    }}
                                />
                                );
                            })
                            }
                        </Geographies>
                      </ZoomableGroup>
                    </ComposableMap>
                    {tooltipContent && (
                        <div className="absolute bottom-2 left-2 bg-gray-800 text-white text-sm px-2 py-1 rounded shadow-lg">
                            {tooltipContent}
                        </div>
                    )}
                </div>
            </div>

            {/* Charts */}
            <div className="lg:col-span-2 space-y-5 flex flex-col">
                <div className="flex-1 bg-gray-900 rounded-lg shadow-lg p-4 flex flex-col">
                    <h2 className="text-xl font-semibold mb-4 text-teal-400">Cessões por Modalidade</h2>
                    <ResponsiveContainer width="100%" height="100%">
                        <BarChart data={chartData.bar} layout="vertical" margin={{ top: 5, right: 20, left: 60, bottom: 5 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#4A5568" />
                            <XAxis type="number" stroke="#A0AEC0" />
                            <YAxis type="category" dataKey="name" stroke="#A0AEC0" width={80} tick={{ fontSize: 12 }}/>
                            <Tooltip contentStyle={{ backgroundColor: '#1A202C', border: '1px solid #2D3748' }} cursor={{fill: 'rgba(113, 128, 150, 0.2)'}}/>
                            <Bar dataKey="cessoes" fill="#2DD4BF" />
                        </BarChart>
                    </ResponsiveContainer>
                </div>
                <div className="flex-1 bg-gray-900 rounded-lg shadow-lg p-4 flex flex-col">
                    <h2 className="text-xl font-semibold mb-4 text-teal-400">Distribuição por Situação</h2>
                     <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                            <Pie data={chartData.pie} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80} label>
                                {chartData.pie.map((entry, index) => (
                                    <Cell key={`cell-${index}`} fill={PIE_CHART_COLORS[entry.name as keyof typeof PIE_CHART_COLORS] || '#8884d8'} />
                                ))}
                            </Pie>
                            <Tooltip contentStyle={{ backgroundColor: '#1A202C', border: '1px solid #2D3748' }} />
                            <Legend />
                        </PieChart>
                    </ResponsiveContainer>
                </div>
            </div>
        </div>
      </main>
    </div>
  );
};

export default App;
