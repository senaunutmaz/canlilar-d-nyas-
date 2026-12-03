import React, { useState, useEffect, useRef } from 'react';
import {
  resolveSearchIntent,
  discoverSpeciesByGroup,
  enrichDiscoveryPageItems,
  expandTaxonCandidateToSubgroupsPaged,
  enrichSubgroupLabels,
  fetchVerifiedFallbackPhoto,
  TaxonSubgroupExpansionResult,
} from '../services/gbif';
import {
  TaxonGroupCandidate,
  DiscoveredSpeciesItem,
  SpeciesDiscoveryResult,
  SearchErrorType,
  SubgroupPaginationMeta,
} from '../types/biodiversity';
import {
  Compass,
  Globe2,
  ChevronRight,
  ChevronLeft,
  AlertCircle,
  Layers,
  HelpCircle,
  X,
  ArrowUpRight,
  Database,
  ImageOff,
  ChevronDown,
  CheckCircle2,
  FolderTree,
} from 'lucide-react';

interface TaxonGroupExplorerProps {
  searchQuery: string;
  countryCode: string;
  onSelectSpecies: (scientificName: string, country: string, turkishName?: string) => void;
  onBackToDefault: () => void;
  onCountryChange: (country: string) => void;
}

interface DrillHistoryEntry {
  label: string;
  groups: TaxonGroupCandidate[];
  activeGroupId: string;
  subgroupMeta: SubgroupPaginationMeta | null;
}

export const TaxonGroupExplorer: React.FC<TaxonGroupExplorerProps> = ({
  searchQuery,
  countryCode,
  onSelectSpecies,
  onBackToDefault,
  onCountryChange,
}) => {
  const [isLoadingIntent, setIsLoadingIntent] = useState<boolean>(true);
  const [isLoadingSpecies, setIsLoadingSpecies] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [errorType, setErrorType] = useState<SearchErrorType | null>(null);

  const [groups, setGroups] = useState<TaxonGroupCandidate[]>([]);
  const [activeGroupId, setActiveGroupId] = useState<string>('');
  const [subgroupMeta, setSubgroupMeta] = useState<SubgroupPaginationMeta | null>(null);
  const [discoveryResult, setDiscoveryResult] = useState<SpeciesDiscoveryResult | null>(null);
  const [drillStack, setDrillStack] = useState<DrillHistoryEntry[]>([]);
  const [isDrillingDown, setIsDrillingDown] = useState<boolean>(false);

  const [currentPage, setCurrentPage] = useState<number>(1);
  const [includeFossil, setIncludeFossil] = useState<boolean>(false);
  const [currentCountry, setCurrentCountry] = useState<string>(countryCode);
  const [visibleSubgroupCount, setVisibleSubgroupCount] = useState<number>(16);
  const [isLoadingMoreSubgroups, setIsLoadingMoreSubgroups] = useState<boolean>(false);

  const [failedPhotoUrls, setFailedPhotoUrls] = useState<Record<string, boolean>>({});
  const [enrichingPhotoKeys, setEnrichingPhotoKeys] = useState<Record<number, boolean>>({});
  const browserRetryAttemptedRef = useRef<Set<number>>(new Set());

  const requestSeqRef = useRef<number>(0);
  const subgroupSeqRef = useRef<number>(0);
  const prevQueryRef = useRef<string>('');
  const prevCountryRef = useRef<string>(countryCode);
  const containerTopRef = useRef<HTMLDivElement | null>(null);

  const markPhotoFailed = async (item: DiscoveredSpeciesItem) => {
    const failedUrl = item.photoUrl;
    if (failedUrl) {
      setFailedPhotoUrls((prev) => ({ ...prev, [failedUrl]: true }));
    }

    const itemKey = item.acceptedUsageKey || item.usageKey;
    if (!itemKey || browserRetryAttemptedRef.current.has(itemKey)) {
      return;
    }

    browserRetryAttemptedRef.current.add(itemKey);
    const activeSeq = requestSeqRef.current;
    setEnrichingPhotoKeys((prev) => ({ ...prev, [itemKey]: true }));

    try {
      const fallback = await fetchVerifiedFallbackPhoto(item.canonicalName, itemKey, {
        excludeUrls: failedUrl ? new Set([failedUrl]) : undefined,
        includeInatSynonymCheck: true,
      });

      if (activeSeq !== requestSeqRef.current) return;

      if (fallback?.photoUrl) {
        setDiscoveryResult((prev) => {
          if (!prev) return prev;
          return {
            ...prev,
            species: prev.species.map((sp) => {
              const spKey = sp.acceptedUsageKey || sp.usageKey;
              if (spKey !== itemKey) return sp;
              return {
                ...sp,
                photoUrl: fallback.photoUrl,
                photoAttribution: fallback.photoAttribution,
                photoSource: fallback.photoSource,
                inaturalistUrl: fallback.inatUrl || sp.inaturalistUrl,
              };
            }),
          };
        });
      }
    } catch {
      // Tarayıcı düzeyinde fallback bulunamazsa yer tutucu gösterilir
    } finally {
      if (activeSeq === requestSeqRef.current) {
        setEnrichingPhotoKeys((prev) => {
          const next = { ...prev };
          delete next[itemKey];
          return next;
        });
      }
    }
  };

  useEffect(() => {
    setCurrentCountry(countryCode);
    const queryChanged = prevQueryRef.current !== searchQuery;
    const countryChanged = prevCountryRef.current !== countryCode;

    if (queryChanged || groups.length === 0) {
      prevQueryRef.current = searchQuery;
      prevCountryRef.current = countryCode;
      setDrillStack([]);
      setVisibleSubgroupCount(16);
      setSubgroupMeta(null);
      setCurrentPage(1);
      setDiscoveryResult(null);
      browserRetryAttemptedRef.current.clear();
      setFailedPhotoUrls({});
      setEnrichingPhotoKeys({});
      loadGroupIntent(searchQuery, countryCode);
    } else if (countryChanged && activeGroupId) {
      prevCountryRef.current = countryCode;
      loadSpeciesForGroup(groups, activeGroupId, countryCode, 1, includeFossil);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchQuery, countryCode]);

  const triggerSubgroupLabelEnrichment = (targetGroups: TaxonGroupCandidate[], startIdx = 0, count = 12) => {
    const subSeq = subgroupSeqRef.current;
    enrichSubgroupLabels(targetGroups, startIdx, count)
      .then((enriched) => {
        if (subSeq !== subgroupSeqRef.current) return;
        setGroups(enriched);
      })
      .catch(() => {
        // Bilimsel adlar mevcut kalır
      });
  };

  const loadGroupIntent = async (query: string, cc: string) => {
    const seq = ++requestSeqRef.current;
    const subSeq = ++subgroupSeqRef.current;
    setIsLoadingIntent(true);
    setErrorMessage(null);
    setErrorType(null);

    try {
      const intent = await resolveSearchIntent(query, cc);
      if (seq !== requestSeqRef.current) return;

      if (intent.mode === 'SINGLE_SPECIES' && intent.matchedSpecies) {
        onSelectSpecies(
          intent.matchedSpecies.canonicalName || intent.matchedSpecies.scientificName,
          cc,
          intent.matchedSpecies.turkishName
        );
        return;
      }

      if (intent.mode === 'TAXON_GROUP_DISCOVERY' && intent.groups && intent.groups.length > 0) {
        const nextActiveId = intent.activeGroupId || intent.groups[0].id;
        setGroups(intent.groups);
        setActiveGroupId(nextActiveId);
        setSubgroupMeta(intent.subgroupPagination || null);
        setIsLoadingIntent(false);

        if (subSeq === subgroupSeqRef.current) {
          triggerSubgroupLabelEnrichment(intent.groups, 0, 12);
        }

        await loadSpeciesForGroup(intent.groups, nextActiveId, cc, 1, includeFossil);
        return;
      }

      setIsLoadingIntent(false);
      setErrorType('NOT_FOUND');
      setErrorMessage(
        intent.reason ||
          `"${query}" için GBIF Backbone arşivinde doğrulanmış bir canlı grubu veya tür bulunamadı.`
      );
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      setIsLoadingIntent(false);
      setErrorType('ERROR');
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Taksonomik keşif verileri yüklenirken bir ağ veya sunucu hatası oluştu.'
      );
    }
  };

  const loadSpeciesForGroup = async (
    targetGroups: TaxonGroupCandidate[],
    gid: string,
    cc: string,
    page: number,
    fossil: boolean
  ) => {
    const seq = ++requestSeqRef.current;
    setIsLoadingSpecies(true);
    setErrorMessage(null);
    setErrorType(null);
    setCurrentPage(page);

    browserRetryAttemptedRef.current.clear();
    setFailedPhotoUrls({});
    setEnrichingPhotoKeys({});

    try {
      const res = await discoverSpeciesByGroup(targetGroups, {
        countryCode: cc,
        groupId: gid,
        page,
        pageSize: 16,
        includeFossilOnly: fossil,
        enrichWithInaturalist: false,
        groups: targetGroups,
      });

      if (seq !== requestSeqRef.current) return;

      setDiscoveryResult(res);
      setIsLoadingSpecies(false);

      const pendingKeys: Record<number, boolean> = {};
      for (const sp of res.species) {
        const k = sp.acceptedUsageKey || sp.usageKey;
        if (!sp.photoUrl && k) {
          pendingKeys[k] = true;
        }
      }
      setEnrichingPhotoKeys(pendingKeys);

      if (res.species.length > 0) {
        enrichDiscoveryPageItems(res.species, {
          shouldCancel: () => seq !== requestSeqRef.current,
          onUpdate: (updatedItems, completedKeys) => {
            if (seq !== requestSeqRef.current) return;
            setDiscoveryResult((prev) => {
              if (!prev) return prev;
              const byKey = new Map<number, DiscoveredSpeciesItem>();
              for (const u of updatedItems) {
                byKey.set(u.acceptedUsageKey || u.usageKey, u);
              }
              return {
                ...prev,
                species: prev.species.map((sp) => {
                  const k = sp.acceptedUsageKey || sp.usageKey;
                  return byKey.get(k) || sp;
                }),
              };
            });
            setEnrichingPhotoKeys((prev) => {
              const next = { ...prev };
              for (const ck of completedKeys) {
                delete next[ck];
              }
              return next;
            });
          },
        })
          .catch(() => {
            // Görsel zenginleştirme hatasında kartlar korunur
          })
          .finally(() => {
            if (seq === requestSeqRef.current) {
              setEnrichingPhotoKeys({});
            }
          });
      } else {
        setEnrichingPhotoKeys({});
      }
    } catch (err) {
      if (seq !== requestSeqRef.current) return;
      setIsLoadingSpecies(false);
      setEnrichingPhotoKeys({});
      setErrorType('ERROR');
      setErrorMessage(
        err instanceof Error
          ? err.message
          : 'Tür kataloğu GBIF servisinden alınırken bir hata oluştu.'
      );
    }
  };

  const handleSubgroupChange = (gid: string) => {
    if (gid === activeGroupId && discoveryResult) return;
    setActiveGroupId(gid);
    loadSpeciesForGroup(groups, gid, currentCountry, 1, includeFossil);
  };

  const handleDrillDownSubgroup = async (group: TaxonGroupCandidate) => {
    if (!group.canDrillDown || isDrillingDown) return;
    const subSeq = ++subgroupSeqRef.current;
    setIsDrillingDown(true);

    try {
      const expanded: TaxonSubgroupExpansionResult = await expandTaxonCandidateToSubgroupsPaged(group, {
        countryCode: currentCountry,
      });
      if (subSeq !== subgroupSeqRef.current) return;

      if (expanded.groups.length <= 1) {
        // Tekil alt grup kaldıysa mevcut grubu doğrudan seç
        handleSubgroupChange(group.id);
        return;
      }

      setDrillStack((prev) => [
        ...prev,
        {
          label: group.turkishName || group.scientificName,
          groups,
          activeGroupId,
          subgroupMeta,
        },
      ]);

      const nextActive = expanded.groups[0].id;
      setGroups(expanded.groups);
      setActiveGroupId(nextActive);
      setSubgroupMeta(expanded.pagination);
      setVisibleSubgroupCount(16);

      triggerSubgroupLabelEnrichment(expanded.groups, 0, 12);
      await loadSpeciesForGroup(expanded.groups, nextActive, currentCountry, 1, includeFossil);
    } catch {
      // Hata durumunda mevcut görünüm korunur
    } finally {
      if (subSeq === subgroupSeqRef.current) {
        setIsDrillingDown(false);
      }
    }
  };

  const handleDrillBreadcrumbBack = (targetIndex: number) => {
    const entry = drillStack[targetIndex];
    if (!entry) return;
    ++subgroupSeqRef.current;
    setDrillStack((prev) => prev.slice(0, targetIndex));
    setGroups(entry.groups);
    setActiveGroupId(entry.activeGroupId);
    setSubgroupMeta(entry.subgroupMeta);
    setVisibleSubgroupCount(16);
    loadSpeciesForGroup(entry.groups, entry.activeGroupId, currentCountry, 1, includeFossil);
  };

  const handleRevealMoreSubgroups = async () => {
    if (visibleSubgroupCount < groups.length) {
      const nextCount = Math.min(groups.length, visibleSubgroupCount + 16);
      triggerSubgroupLabelEnrichment(groups, visibleSubgroupCount, 16);
      setVisibleSubgroupCount(nextCount);
      return;
    }

    if (!subgroupMeta?.hasMore || isLoadingMoreSubgroups) return;
    const subSeq = subgroupSeqRef.current;
    setIsLoadingMoreSubgroups(true);

    try {
      const nextRes = await expandTaxonCandidateToSubgroupsPaged(subgroupMeta.parentGroup, {
        countryCode: currentCountry,
        existingResult: {
          groups,
          pagination: subgroupMeta,
        },
        maxPagesPerBatch: 1,
      });

      if (subSeq !== subgroupSeqRef.current) return;

      const prevLen = groups.length;
      setGroups(nextRes.groups);
      setSubgroupMeta(nextRes.pagination);
      setVisibleSubgroupCount(Math.min(nextRes.groups.length, prevLen + 16));
      if (nextRes.groups.length > prevLen) {
        triggerSubgroupLabelEnrichment(nextRes.groups, prevLen, 16);
      }
    } catch {
      // Alt grup devamı yüklenemedi
    } finally {
      if (subSeq === subgroupSeqRef.current) {
        setIsLoadingMoreSubgroups(false);
      }
    }
  };

  const handleCountryToggle = (nextCc: string) => {
    if (nextCc === currentCountry) return;
    prevCountryRef.current = nextCc;
    setCurrentCountry(nextCc);
    onCountryChange(nextCc);
    if (groups.length > 0 && activeGroupId) {
      loadSpeciesForGroup(groups, activeGroupId, nextCc, 1, includeFossil);
    }
  };

  const handleFossilToggle = () => {
    const nextFossil = !includeFossil;
    setIncludeFossil(nextFossil);
    if (groups.length > 0 && activeGroupId) {
      loadSpeciesForGroup(groups, activeGroupId, currentCountry, 1, nextFossil);
    }
  };

  const handlePageChange = (nextPage: number) => {
    if (nextPage < 1 || isLoadingSpecies) return;
    loadSpeciesForGroup(groups, activeGroupId, currentCountry, nextPage, includeFossil);
    if (containerTopRef.current) {
      containerTopRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const getExistenceBadge = (status?: DiscoveredSpeciesItem['existenceStatus']) => {
    switch (status) {
      case 'FOSSIL_OR_EXTINCT':
        return {
          label: 'FOSİL / SOYU TÜKENMİŞ',
          cls: 'bg-[#FDF6EC]/95 border-[#F3D9B5] text-[#6E4716]',
        };
      case 'HISTORICAL_OR_UNCERTAIN':
        return {
          label: 'TARİHSEL / BELİRSİZ',
          cls: 'bg-amber-50/95 border-amber-300 text-amber-900',
        };
      case 'LIVING':
      default:
        return {
          label: 'DOĞRULANMIŞ',
          cls: 'bg-white/95 border-[#D6E4DC] text-[#247A63]',
        };
    }
  };

  const getIucnBadge = (status?: string) => {
    switch (status?.toUpperCase()) {
      case 'EX':
        return { bg: 'bg-zinc-100/95 border-zinc-400 text-zinc-800', code: 'EX' };
      case 'EW':
        return { bg: 'bg-purple-50/95 border-purple-400 text-purple-900', code: 'EW' };
      case 'CR':
        return { bg: 'bg-rose-50/95 border-rose-400 text-rose-900', code: 'CR' };
      case 'EN':
        return { bg: 'bg-orange-50/95 border-orange-400 text-orange-900', code: 'EN' };
      case 'VU':
        return { bg: 'bg-amber-50/95 border-amber-400 text-amber-900', code: 'VU' };
      case 'NT':
        return { bg: 'bg-yellow-50/95 border-yellow-400 text-yellow-900', code: 'NT' };
      case 'LC':
        return { bg: 'bg-[#DDEFE3]/95 border-[#8CCFB0] text-[#1E5E4C]', code: 'LC' };
      case 'DD':
        return { bg: 'bg-purple-50/95 border-purple-300 text-purple-900', code: 'DD' };
      default:
        return null;
    }
  };

  const activeGroup = groups.find((g) => g.id === activeGroupId) || groups[0];
  const visibleGroups = groups.slice(0, visibleSubgroupCount);
  const hasMoreSubgroupsToShow =
    visibleSubgroupCount < groups.length || Boolean(subgroupMeta?.hasMore);

  if (isLoadingIntent) {
    return (
      <div className="bg-white rounded-3xl p-10 border border-[#D6E4DC] shadow-sm text-center">
        <div className="w-10 h-10 border-3 border-[#DDEFE3] border-t-[#247A63] rounded-full animate-spin mx-auto mb-4" />
        <h2 className="text-lg font-bold text-[#1E332B] mb-1">
          "{searchQuery}" Taksonomik Grubu Çözümleniyor
        </h2>
        <p className="text-xs text-[#556B62]">
          GBIF Backbone Taxonomy üzerinde alt gruplar ve kabul edilmiş tür hiyerarşisi doğrulanıyor...
        </p>
      </div>
    );
  }

  if (errorMessage && (!discoveryResult || errorType === 'NOT_FOUND')) {
    return (
      <div className="bg-white rounded-3xl p-8 sm:p-10 border border-[#D6E4DC] shadow-sm text-center">
        <div
          className={`w-12 h-12 rounded-2xl flex items-center justify-center mx-auto mb-4 ${
            errorType === 'ERROR'
              ? 'bg-rose-50 text-rose-600 border border-rose-200'
              : 'bg-[#FDF6EC] text-[#9A631A] border border-[#F3D9B5]'
          }`}
        >
          {errorType === 'ERROR' ? (
            <AlertCircle className="w-6 h-6" />
          ) : (
            <HelpCircle className="w-6 h-6" />
          )}
        </div>
        <h2 className="text-xl font-bold text-[#1E332B] mb-2">
          {errorType === 'ERROR' ? 'Veri Servisine Erişilemedi' : 'Eşleşen Canlı Grubu Bulunamadı'}
        </h2>
        <p className="text-sm text-[#556B62] max-w-xl mx-auto mb-6 leading-relaxed">
          {errorMessage}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          {errorType === 'ERROR' && (
            <button
              type="button"
              onClick={() => loadGroupIntent(searchQuery, currentCountry)}
              className="px-5 py-2.5 bg-[#247A63] hover:bg-[#1D6350] text-white text-xs font-bold rounded-xl transition-colors cursor-pointer"
            >
              Tekrar Dene
            </button>
          )}
          <button
            type="button"
            onClick={onBackToDefault}
            className="px-5 py-2.5 bg-[#F5F9F4] hover:bg-[#DDEFE3] text-[#1E332B] text-xs font-semibold rounded-xl border border-[#D6E4DC] transition-colors cursor-pointer"
          >
            Ana Sayfaya Dön
          </button>
        </div>
      </div>
    );
  }

  return (
    <div ref={containerTopRef} className="space-y-6 animate-fadeIn">
      {/* Header & Controls Panel */}
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-[#D6E4DC] shadow-sm">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5">
          <div>
            <div className="inline-flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-[#247A63] font-semibold mb-2">
              <Compass className="w-3.5 h-3.5" />
              <span>
                GBIF Backbone Dinamik Keşif
                {activeGroup ? ` · ${activeGroup.scientificName} (${activeGroup.rank})` : ''}
              </span>
            </div>
            <h2 className="text-2xl sm:text-3xl font-extrabold text-[#1E332B] tracking-tight">
              {activeGroup?.label || searchQuery}
            </h2>
            {activeGroup?.description && (
              <p className="text-xs sm:text-sm text-[#556B62] mt-2 max-w-3xl leading-relaxed">
                {activeGroup.description}
              </p>
            )}
          </div>

          {/* Scope & Exit Actions */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <div className="inline-flex rounded-xl bg-[#F5F9F4] p-1 border border-[#D6E4DC]">
              <button
                type="button"
                onClick={() => handleCountryToggle('TR')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
                  currentCountry === 'TR'
                    ? 'bg-[#247A63] text-white shadow-xs'
                    : 'text-[#556B62] hover:text-[#1E332B]'
                }`}
              >
                <Globe2 className="w-3.5 h-3.5" />
                <span>Türkiye (TR)</span>
              </button>
              <button
                type="button"
                onClick={() => handleCountryToggle('')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
                  currentCountry === ''
                    ? 'bg-[#247A63] text-white shadow-xs'
                    : 'text-[#556B62] hover:text-[#1E332B]'
                }`}
              >
                <Globe2 className="w-3.5 h-3.5" />
                <span>Küresel</span>
              </button>
            </div>

            <button
              type="button"
              onClick={handleFossilToggle}
              className={`px-3.5 py-2 rounded-xl text-xs font-semibold border transition-colors cursor-pointer ${
                includeFossil
                  ? 'bg-[#FDF6EC] text-[#6E4716] border-[#F3D9B5]'
                  : 'bg-[#F5F9F4] text-[#556B62] hover:text-[#1E332B] border-[#D6E4DC]'
              }`}
            >
              {includeFossil ? 'Fosil Kayıtlar: Açık' : 'Fosil Kayıtlar: Kapalı'}
            </button>

            <button
              type="button"
              onClick={onBackToDefault}
              className="px-3.5 py-2 bg-[#F5F9F4] hover:bg-[#DDEFE3]/60 text-[#556B62] hover:text-[#1E332B] rounded-xl text-xs font-semibold border border-[#D6E4DC] transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Kapat</span>
            </button>
          </div>
        </div>

        {/* Drill-down Breadcrumbs */}
        {drillStack.length > 0 && (
          <div className="mt-5 flex flex-wrap items-center gap-1.5 text-xs bg-[#F5F9F4] px-3.5 py-2 rounded-xl border border-[#D6E4DC]">
            <FolderTree className="w-3.5 h-3.5 text-[#247A63] mr-1" />
            {drillStack.map((entry, idx) => (
              <React.Fragment key={idx}>
                <button
                  type="button"
                  onClick={() => handleDrillBreadcrumbBack(idx)}
                  className="text-[#247A63] hover:underline font-semibold cursor-pointer"
                >
                  {entry.label}
                </button>
                <ChevronRight className="w-3.5 h-3.5 text-[#556B62]" />
              </React.Fragment>
            ))}
            <span className="text-[#1E332B] font-bold">
              {subgroupMeta?.parentGroup?.turkishName ||
                subgroupMeta?.parentGroup?.scientificName ||
                'Alt Gruplar'}
            </span>
          </div>
        )}

        {/* Subgroup Selector Tabs */}
        {groups.length > 1 && (
          <div className="mt-6 pt-5 border-t border-[#E6EFEA]">
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#1E332B]">
                <Layers className="w-4 h-4 text-[#247A63]" />
                <span>Taksonomik Alt Gruplar</span>
                <span className="text-[11px] font-normal text-[#556B62]">
                  ({groups.length} grup{subgroupMeta?.hasMore ? '+' : ''})
                </span>
              </div>
              {activeGroup?.canDrillDown && !activeGroup.isParentOverview && (
                <button
                  type="button"
                  disabled={isDrillingDown}
                  onClick={() => handleDrillDownSubgroup(activeGroup)}
                  className="text-xs font-semibold text-[#247A63] hover:text-[#1D6350] bg-[#DDEFE3]/70 hover:bg-[#DDEFE3] px-3 py-1.5 rounded-lg border border-[#8CCFB0] transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <FolderTree className="w-3.5 h-3.5" />
                  <span>
                    {isDrillingDown
                      ? 'Alt Dallar Yükleniyor...'
                      : `${activeGroup.scientificName} Alt Dallarına İn`}
                  </span>
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {visibleGroups.map((g) => {
                const isActive = g.id === activeGroupId;
                return (
                  <div key={g.id} className="inline-flex items-center">
                    <button
                      type="button"
                      onClick={() => handleSubgroupChange(g.id)}
                      className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all flex items-center gap-2 cursor-pointer border ${
                        isActive
                          ? 'bg-[#247A63] text-white border-[#247A63] shadow-xs font-bold'
                          : 'bg-[#F5F9F4] text-[#1E332B] hover:bg-[#DDEFE3]/70 border-[#D6E4DC]'
                      }`}
                    >
                      <span>{g.label}</span>
                      {g.isExtinct && (
                        <span
                          className={`text-[10px] px-1.5 py-0.5 rounded-md ${
                            isActive
                              ? 'bg-white/20 text-white'
                              : 'bg-[#FDF6EC] text-[#6E4716] border border-[#F3D9B5]'
                          }`}
                        >
                          Fosil
                        </span>
                      )}
                    </button>
                  </div>
                );
              })}

              {hasMoreSubgroupsToShow && (
                <button
                  type="button"
                  onClick={handleRevealMoreSubgroups}
                  disabled={isLoadingMoreSubgroups}
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-white hover:bg-[#DDEFE3]/50 text-[#247A63] border border-dashed border-[#8CCFB0] transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <ChevronDown className="w-3.5 h-3.5" />
                  <span>
                    {isLoadingMoreSubgroups ? 'Yükleniyor...' : 'Daha Fazla Alt Grup'}
                  </span>
                </button>
              )}
            </div>
          </div>
        )}

        {/* Scope Summary & Data Quality Notice */}
        {discoveryResult && (
          <div className="mt-5 pt-4 border-t border-[#E6EFEA] flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-2.5 text-[#556B62]">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#DDEFE3]/60 text-[#1E332B] font-semibold border border-[#8CCFB0]/60">
                <Database className="w-3.5 h-3.5 text-[#247A63]" />
                <span>
                  {discoveryResult.pagination.filteredCatalogCount !== null &&
                  discoveryResult.pagination.filteredCatalogCount !== undefined
                    ? `${discoveryResult.pagination.filteredCatalogCount.toLocaleString('tr-TR')} Doğrulanmış Tür`
                    : `${discoveryResult.pagination.totalDiscovered.toLocaleString('tr-TR')}+ Tür`}
                </span>
              </span>

              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#F5F9F4] text-[#1E332B] font-medium border border-[#D6E4DC]">
                <CheckCircle2 className="w-3.5 h-3.5 text-[#247A63]" />
                <span>
                  {discoveryResult.countryName}:{' '}
                  {discoveryResult.totalOccurrencesStatus === 'ERROR'
                    ? 'Veri alınamadı'
                    : discoveryResult.totalOccurrencesInScope !== null
                    ? `${discoveryResult.totalOccurrencesInScope.toLocaleString('tr-TR')} gözlem`
                    : '—'}
                </span>
              </span>
              {(discoveryResult.occurrenceEnrichmentStatus === 'PARTIAL_ERROR' ||
                discoveryResult.occurrenceEnrichmentStatus === 'ERROR') && (
                <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[#FDF6EC] text-[#6E4716] font-semibold border border-[#F3D9B5]">
                  <AlertCircle className="w-3.5 h-3.5 text-[#9A631A]" />
                  <span>
                    {discoveryResult.occurrenceEnrichmentStatus === 'ERROR'
                      ? 'Gözlem Sayısı Alınamadı'
                      : 'Kısmi Veri Uyarısı'}
                  </span>
                </span>
              )}
            </div>

            <div className="text-[11px] text-[#556B62]">
              Sayfa {discoveryResult.pagination.page}
            </div>
          </div>
        )}

        {discoveryResult?.dataQualityNotice && (
          <div
            className={`mt-4 p-3.5 rounded-2xl border text-[11px] leading-relaxed ${
              discoveryResult.occurrenceEnrichmentStatus === 'PARTIAL_ERROR' ||
              discoveryResult.occurrenceEnrichmentStatus === 'ERROR' ||
              discoveryResult.totalOccurrencesStatus === 'ERROR'
                ? 'bg-[#FDF6EC] border-[#F3D9B5] text-[#6E4716]'
                : 'bg-[#F5F9F4] border-[#D6E4DC] text-[#556B62]'
            }`}
          >
            {discoveryResult.dataQualityNotice}
          </div>
        )}

        {discoveryResult?.unresolvedGroups && discoveryResult.unresolvedGroups.length > 0 && (
          <div className="mt-3 p-3.5 rounded-2xl bg-[#FDF6EC] border border-[#F3D9B5] text-[11px] text-[#6E4716] leading-relaxed">
            <strong>Doğrulanamayan alt gruplar:</strong>{' '}
            {discoveryResult.unresolvedGroups
              .map((ug) => `${ug.scientificName} (${ug.reason})`)
              .join(', ')}
          </div>
        )}
      </div>

      {/* Species Grid / Loading / Empty State */}
      {isLoadingSpecies ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
          {Array.from({ length: 8 }).map((_, idx) => (
            <div
              key={idx}
              className="bg-white rounded-2xl p-5 border border-[#D6E4DC] shadow-xs animate-pulse"
            >
              <div className="w-full h-44 rounded-xl bg-[#EEF5F0] mb-4" />
              <div className="h-4 bg-[#EEF5F0] rounded w-3/4 mb-2" />
              <div className="h-3 bg-[#EEF5F0] rounded w-1/2 mb-4" />
              <div className="h-8 bg-[#EEF5F0] rounded-lg w-full" />
            </div>
          ))}
        </div>
      ) : errorMessage && discoveryResult === null ? (
        <div className="bg-white rounded-3xl p-8 border border-rose-200 text-center shadow-xs">
          <AlertCircle className="w-8 h-8 text-rose-600 mx-auto mb-3" />
          <p className="text-sm text-[#1E332B] font-semibold mb-2">
            Tür listesi alınırken hata oluştu
          </p>
          <p className="text-xs text-[#556B62] mb-4">{errorMessage}</p>
          <button
            type="button"
            onClick={() =>
              loadSpeciesForGroup(groups, activeGroupId, currentCountry, currentPage, includeFossil)
            }
            className="px-4 py-2 bg-[#247A63] text-white text-xs font-bold rounded-xl cursor-pointer"
          >
            Yeniden Dene
          </button>
        </div>
      ) : discoveryResult && discoveryResult.species.length === 0 ? (
        <div className="bg-white rounded-3xl p-10 border border-[#D6E4DC] text-center shadow-xs">
          <div className="w-12 h-12 rounded-2xl bg-[#FDF6EC] border border-[#F3D9B5] text-[#9A631A] flex items-center justify-center mx-auto mb-4">
            <Compass className="w-6 h-6" />
          </div>
          <h3 className="text-lg font-bold text-[#1E332B] mb-2">
            Bu Kapsamda Gösterilecek Tür Bulunamadı
          </h3>
          <p className="text-xs sm:text-sm text-[#556B62] max-w-lg mx-auto mb-5 leading-relaxed">
            {discoveryResult.catalogErrorMessage ||
              `${activeGroup?.label || searchQuery} için seçili filtrelerle (${discoveryResult.countryName}) eşleşen tür kaydı bulunamadı.`}
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3">
            {currentCountry !== '' && (
              <button
                type="button"
                onClick={() => handleCountryToggle('')}
                className="px-4 py-2 bg-[#247A63] hover:bg-[#1D6350] text-white text-xs font-bold rounded-xl cursor-pointer"
              >
                Küresel Kapsamda Ara
              </button>
            )}
            {!includeFossil && (
              <button
                type="button"
                onClick={handleFossilToggle}
                className="px-4 py-2 bg-[#F5F9F4] hover:bg-[#DDEFE3] text-[#1E332B] text-xs font-semibold rounded-xl border border-[#D6E4DC] cursor-pointer"
              >
                Fosil Kayıtları Dahil Et
              </button>
            )}
          </div>
        </div>
      ) : discoveryResult ? (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {discoveryResult.species.map((item) => {
              const itemKey = item.acceptedUsageKey || item.usageKey;
              const isPhotoBroken = Boolean(item.photoUrl && failedPhotoUrls[item.photoUrl]);
              const showPhoto = Boolean(item.photoUrl && !isPhotoBroken);
              const isCheckingPhoto = !showPhoto && Boolean(enrichingPhotoKeys[itemKey]);
              const existenceBadge = getExistenceBadge(item.existenceStatus);
              const iucnBadge = getIucnBadge(item.iucnStatus);

              const scopeCountLabel =
                item.gbifRecordStatus === 'ERROR'
                  ? 'Veri alınamadı'
                  : typeof item.gbifRecordCount === 'number'
                  ? item.gbifRecordCount.toLocaleString('tr-TR')
                  : '—';

              const globalCountLabel =
                item.globalRecordStatus === 'ERROR'
                  ? 'Veri alınamadı'
                  : typeof item.globalRecordCount === 'number'
                  ? item.globalRecordCount.toLocaleString('tr-TR')
                  : '—';

              return (
                <div
                  key={itemKey}
                  onClick={() =>
                    onSelectSpecies(item.canonicalName, currentCountry, item.turkishName)
                  }
                  className="group bg-white hover:bg-[#F9FCF8] rounded-2xl p-5 border border-[#D6E4DC] hover:border-[#8CCFB0] shadow-xs hover:shadow-md transition-all duration-200 flex flex-col justify-between cursor-pointer relative overflow-hidden"
                >
                  <div>
                    {/* Photo / Checking / Missing Placeholder */}
                    {showPhoto ? (
                      <div className="w-full h-44 rounded-xl overflow-hidden mb-4 bg-[#F5F9F4] border border-[#E6EFEA] relative">
                        <img
                          src={item.photoUrl}
                          alt={
                            item.turkishName
                              ? `${item.turkishName} (${item.canonicalName})`
                              : item.canonicalName
                          }
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                          referrerPolicy="no-referrer"
                          onError={() => markPhotoFailed(item)}
                        />
                        {iucnBadge && (
                          <div className="absolute top-2.5 left-2.5">
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold border shadow-xs backdrop-blur-xs ${iucnBadge.bg}`}
                            >
                              {iucnBadge.code}
                            </span>
                          </div>
                        )}
                        <div className="absolute top-2.5 right-2.5">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[9px] font-mono font-semibold border shadow-xs backdrop-blur-xs ${existenceBadge.cls}`}
                          >
                            {existenceBadge.label}
                          </span>
                        </div>
                      </div>
                    ) : isCheckingPhoto ? (
                      <div className="w-full h-44 rounded-xl mb-4 bg-[#F5F9F4] border border-[#D6E4DC] relative flex flex-col items-center justify-center p-4 text-center">
                        {iucnBadge && (
                          <div className="absolute top-2.5 left-2.5">
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold border ${iucnBadge.bg}`}
                            >
                              {iucnBadge.code}
                            </span>
                          </div>
                        )}
                        <div className="absolute top-2.5 right-2.5">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[9px] font-mono font-semibold border ${existenceBadge.cls}`}
                          >
                            {existenceBadge.label}
                          </span>
                        </div>
                        <div className="w-5 h-5 border-2 border-[#DDEFE3] border-t-[#247A63] rounded-full animate-spin mb-2 mt-4" />
                        <span className="text-[11px] font-medium text-[#556B62]">
                          Görsel kontrol ediliyor...
                        </span>
                      </div>
                    ) : (
                      <div className="w-full h-44 rounded-xl mb-4 bg-[#F5F9F4] border border-[#D6E4DC] relative flex flex-col items-center justify-center p-4 text-center">
                        {iucnBadge && (
                          <div className="absolute top-2.5 left-2.5">
                            <span
                              className={`px-2 py-0.5 rounded-md text-[10px] font-mono font-bold border ${iucnBadge.bg}`}
                            >
                              {iucnBadge.code}
                            </span>
                          </div>
                        )}
                        <div className="absolute top-2.5 right-2.5">
                          <span
                            className={`px-2 py-0.5 rounded-md text-[9px] font-mono font-semibold border ${existenceBadge.cls}`}
                          >
                            {existenceBadge.label}
                          </span>
                        </div>
                        <ImageOff className="w-6 h-6 text-[#556B62]/50 mb-1.5 mt-4" />
                        <span className="text-[11px] font-medium text-[#556B62]">
                          Görsel kaydı bulunamadı
                        </span>
                      </div>
                    )}

                    {/* Names & Taxonomy Metadata */}
                    <div className="mb-3">
                      <h3 className="text-base font-bold text-[#1E332B] group-hover:text-[#247A63] transition-colors line-clamp-1">
                        {item.turkishName || item.canonicalName}
                      </h3>
                      <p className="text-xs italic font-serif text-[#247A63] font-medium mt-0.5 line-clamp-1">
                        {item.canonicalName}
                      </p>
                      {item.englishName && !item.turkishName && (
                        <p className="text-[11px] text-[#556B62] mt-0.5 line-clamp-1">
                          {item.englishName}
                        </p>
                      )}
                      <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[10px] text-[#556B62]">
                        {item.family && (
                          <span className="px-2 py-0.5 rounded-md bg-[#F5F9F4] border border-[#D6E4DC]">
                            {item.family}
                          </span>
                        )}
                        {item.synonymOf && (
                          <span className="px-2 py-0.5 rounded-md bg-[#FDF6EC] border border-[#F3D9B5] text-[#6E4716]">
                            Sinonim: {item.synonymOf}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Observation Counts & Action Footer */}
                  <div>
                    <div className="grid grid-cols-2 gap-2 mb-3 pt-3 border-t border-[#E6EFEA]">
                      <div className="bg-[#F5F9F4] rounded-lg px-2.5 py-1.5 border border-[#E6EFEA]">
                        <div className="text-[10px] text-[#556B62]">
                          {currentCountry === 'TR' ? 'TR Gözlemi' : 'Bölgesel'}
                        </div>
                        <div
                          className={`text-xs font-bold tabular-nums ${
                            item.gbifRecordStatus === 'ERROR'
                              ? 'text-rose-700'
                              : 'text-[#1E332B]'
                          }`}
                        >
                          {scopeCountLabel}
                        </div>
                      </div>
                      <div className="bg-[#F5F9F4] rounded-lg px-2.5 py-1.5 border border-[#E6EFEA]">
                        <div className="text-[10px] text-[#556B62]">Küresel</div>
                        <div
                          className={`text-xs font-bold tabular-nums ${
                            item.globalRecordStatus === 'ERROR'
                              ? 'text-rose-700'
                              : 'text-[#1E332B]'
                          }`}
                        >
                          {globalCountLabel}
                        </div>
                      </div>
                    </div>

                    {item.excludedSubspeciesNote && (
                      <div
                        className={`mb-2.5 px-2.5 py-1.5 rounded-lg border text-[10px] leading-snug ${
                          /hatası|çıkarılamadı|uygulanamadı/i.test(item.excludedSubspeciesNote)
                            ? 'bg-[#FDF6EC] border-[#F3D9B5] text-[#6E4716]'
                            : 'bg-[#F5F9F4] border-[#D6E4DC] text-[#556B62]'
                        }`}
                      >
                        {item.excludedSubspeciesNote}
                      </div>
                    )}

                    <div className="flex items-center justify-between text-xs pt-1">
                      <span className="text-[10px] text-[#556B62] truncate max-w-[140px]">
                        {item.photoSource || 'GBIF Backbone'}
                      </span>
                      <span className="text-[#247A63] group-hover:text-[#1D6350] font-bold flex items-center gap-1 shrink-0">
                        <span>Analiz Et</span>
                        <ArrowUpRight className="w-3.5 h-3.5 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Pagination Footer */}
          {(currentPage > 1 ||
            discoveryResult.pagination.hasMore ||
            discoveryResult.offsetLimitReached ||
            discoveryResult.serverErrorReached) && (
            <div className="bg-white rounded-2xl p-4 sm:p-5 border border-[#D6E4DC] shadow-xs flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="text-xs text-[#556B62]">
                {discoveryResult.offsetLimitReached ? (
                  <span className="text-[#6E4716] font-medium">
                    GBIF 100.000 sayfalama sınırına ulaşıldı. Daha fazla tür için alt gruplara inebilirsiniz.
                  </span>
                ) : discoveryResult.serverErrorReached ? (
                  <span className="text-rose-700 font-medium">
                    GBIF sayfalamasında geçici sunucu hatası oluştu; mevcut sayfa korundu.
                  </span>
                ) : (
                  <span>
                    Sayfa <strong className="text-[#1E332B]">{currentPage}</strong> gösteriliyor
                  </span>
                )}
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  disabled={currentPage <= 1 || isLoadingSpecies}
                  onClick={() => handlePageChange(currentPage - 1)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#F5F9F4] hover:bg-[#DDEFE3] disabled:opacity-45 text-[#1E332B] border border-[#D6E4DC] transition-colors flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>Önceki Sayfa</span>
                </button>
                <span className="px-3 py-2 rounded-xl text-xs font-bold bg-[#DDEFE3]/60 text-[#247A63] border border-[#8CCFB0]/60 tabular-nums">
                  Sayfa {currentPage}
                </span>
                <button
                  type="button"
                  disabled={!discoveryResult.pagination.hasMore || isLoadingSpecies}
                  onClick={() => handlePageChange(currentPage + 1)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold bg-[#247A63] hover:bg-[#1D6350] disabled:bg-[#DDEFE3] disabled:text-[#556B62] text-white transition-colors flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
                >
                  <span>Sonraki Sayfa</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
};
