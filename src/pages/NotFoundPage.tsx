import React from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Compass, Home, Search } from 'lucide-react';

interface NotFoundPageProps {
  activeCountry: string;
}

export const NotFoundPage: React.FC<NotFoundPageProps> = ({ activeCountry }) => {
  const location = useLocation();
  const navigate = useNavigate();

  const exploreUrl = `/kesfet?country=${encodeURIComponent(activeCountry)}`;

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
      <div className="bg-white rounded-3xl p-6 sm:p-10 border border-[#D6E4DC] shadow-sm text-center">
        <div className="w-14 h-14 rounded-2xl bg-[#DDEFE3] border border-[#8CCFB0] text-[#247A63] flex items-center justify-center mx-auto mb-5">
          <Compass className="w-7 h-7" />
        </div>

        <div className="text-5xl sm:text-6xl font-extrabold tracking-tight text-[#247A63] leading-none mb-3">
          404
        </div>

        <h1 className="text-2xl sm:text-3xl font-extrabold text-[#1E332B] tracking-tight mb-3">
          Sayfa Bulunamadı
        </h1>

        <p className="text-sm text-[#556B62] max-w-md mx-auto leading-relaxed mb-5">
          Aradığınız sayfa Canlı Atlası içinde mevcut değil veya taşınmış olabilir.
        </p>

        <div className="inline-block max-w-full px-4 py-2 rounded-xl bg-[#F5F9F4] border border-[#D6E4DC] text-xs font-mono text-[#556B62] break-all mb-8">
          {location.pathname}
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => navigate('/')}
            className="px-5 py-3 rounded-xl bg-[#247A63] hover:bg-[#1D6350] text-white text-xs sm:text-sm font-bold transition-colors flex items-center justify-center gap-2 shadow-xs cursor-pointer"
          >
            <Home className="w-4 h-4 shrink-0" />
            <span>Ana Sayfaya Dön</span>
          </button>

          <button
            type="button"
            onClick={() => navigate(exploreUrl)}
            className="px-5 py-3 rounded-xl bg-[#F5F9F4] hover:bg-[#DDEFE3]/70 text-[#1E332B] border border-[#D6E4DC] text-xs sm:text-sm font-bold transition-colors flex items-center justify-center gap-2 cursor-pointer"
          >
            <Search className="w-4 h-4 text-[#247A63] shrink-0" />
            <span>Tür Keşfine Git</span>
          </button>
        </div>
      </div>
    </div>
  );
};
