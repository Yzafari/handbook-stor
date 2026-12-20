import React, { useCallback, useState } from 'react';
import { useFocusEffect, useRouter, type Href } from 'expo-router';
import {
  Briefcase,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Gavel,
  GraduationCap,
  RefreshCw,
  UserPlus,
  type LucideIcon,
} from 'lucide-react-native';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import {
  listMarketAuctions,
  listMarketJobs,
  listMyJobAds,
  type MarketJob,
} from '../../../core/network/market';
import { useAuth } from '../../../core/auth/AuthContext';
import { getUi } from '../../../core/theme/gridhandUi';
import { useDesignTokens } from '../../../core/theme/useDesignTokens';
import { MARKET_TEXTS } from '../../market/texts';

type OpportunityItem = {
  title?: string;
  organization?: string;
  deadline?: string;
};

const AUCTION_LINKS = [
  { label: 'سامانه تدارکات الکترونیکی دولت (ستاد)', url: 'https://setadiran.ir' },
  { label: 'سامانه مزایده الکترونیک دولت', url: 'https://eauc.setadiran.ir' },
  { label: 'آریا تندر', url: 'https://ariatender.net' },
  { label: 'پارس نماد (پایگاه مزایدات)', url: 'https://www.parsnamaddata.com' },
  { label: 'ای‌تندر', url: 'https://etender.ir' },
  { label: 'سامانه شفافیت قراردادها', url: 'https://opendata.inso.gov.ir' },
];

const JOB_AD_ACTIONS: { kind: 'JOB_SEEKER' | 'CREDENTIAL_RENT'; label: string; icon: LucideIcon }[] = [
  { kind: 'JOB_SEEKER', label: 'درخواست کار', icon: UserPlus },
  { kind: 'CREDENTIAL_RENT', label: 'اجاره مدرک و سابقه کار', icon: GraduationCap },
];

function readStringField(item: unknown, field: string): string | undefined {
  if (typeof item !== 'object' || item === null || !(field in item)) {
    return undefined;
  }

  const value = (item as Record<string, unknown>)[field];
  return typeof value === 'string' ? value : undefined;
}

function toOpportunityItem(item: unknown): OpportunityItem {
  return {
    title: readStringField(item, 'title'),
    organization: readStringField(item, 'organization'),
    deadline: readStringField(item, 'deadline'),
  };
}

function formatAmount(value: string | null | undefined): string | undefined {
  if (value === null || value === undefined || value === '') return undefined;
  const number = Number(value);
  if (!Number.isFinite(number)) return undefined;
  const grouped = Math.round(number)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ',')
    .replace(/[0-9]/g, (digit) => String.fromCharCode(digit.charCodeAt(0) + 1728));
  return `${grouped} تومان`;
}

function jobAdTitle(job: MarketJob): string {
  if (job.kind === 'JOB_SEEKER') return 'درخواست کار';
  if (job.kind === 'CREDENTIAL_RENT') return 'اجاره مدرک و سابقه کار';
  return job.title ?? '';
}

const JOB_AD_STATUS_LABELS: Record<string, string> = {
  PENDING: 'در انتظار تأیید',
  APPROVED: 'تأییدشده',
  REJECTED: 'ردشده',
};

export function HomeOpportunitiesSection() {
  const router = useRouter();
  const { user } = useAuth();
  const userId = user?.id;
  const { isDark, textAlign, rowDirection } = useDesignTokens();
  const ui = getUi(isDark);
  const [auctions, setAuctions] = useState<OpportunityItem[]>([]);
  const [jobs, setJobs] = useState<MarketJob[]>([]);
  const [myAds, setMyAds] = useState<MarketJob[]>([]);
  const [auctionsAvailable, setAuctionsAvailable] = useState(false);
  const [jobsAvailable, setJobsAvailable] = useState(false);
  const [showAuctionLinks, setShowAuctionLinks] = useState(false);
  const [showJobActions, setShowJobActions] = useState(false);
  const [linkError, setLinkError] = useState('');
  const [refreshing, setRefreshing] = useState(false);

  const loadAll = useCallback(async () => {
    const [auctionResult, jobResult, myResult] = await Promise.allSettled([
      listMarketAuctions(),
      listMarketJobs(),
      userId ? listMyJobAds() : Promise.resolve([] as MarketJob[]),
    ]);

    if (auctionResult.status === 'fulfilled') {
      const items = auctionResult.value;
      setAuctionsAvailable(items.length > 0);
      setAuctions(items.slice(0, 3).map(toOpportunityItem));
    } else {
      setAuctionsAvailable(false);
      setAuctions([]);
    }

    if (jobResult.status === 'fulfilled') {
      const items = jobResult.value;
      setJobsAvailable(Array.isArray(items) && items.length > 0);
      setJobs(Array.isArray(items) ? items.slice(0, 5) : []);
    } else {
      setJobsAvailable(false);
      setJobs([]);
    }

    setMyAds(
      myResult.status === 'fulfilled' && Array.isArray(myResult.value) ? myResult.value : [],
    );
  }, [userId]);

  useFocusEffect(
    useCallback(() => {
      void loadAll();
    }, [loadAll]),
  );

  const refresh = async () => {
    if (refreshing) return;
    setRefreshing(true);
    try {
      await loadAll();
    } finally {
      setRefreshing(false);
    }
  };

  const openLink = async (url: string) => {
    setLinkError('');
    try {
      await Linking.openURL(url);
    } catch {
      setLinkError('باز کردن لینک ناموفق بود.');
    }
  };

  const renderJobs = () => {
    if (!jobsAvailable || jobs.length === 0) {
      return (
        <Text style={[styles.emptyText, { color: ui.muted, textAlign }]}>
          {MARKET_TEXTS.noJobs}
        </Text>
      );
    }

    return jobs.map((job, index) => {
      if (job.kind === 'LEGACY') {
        const details = [job.organization, job.location].filter(
          (value): value is string => Boolean(value),
        );
        return (
          <View
            key={`${job.id}-${index}`}
            style={[styles.item, { borderBottomColor: ui.border }]}
          >
            {!!job.title && (
              <Text style={[styles.itemTitle, { color: ui.text, textAlign }]}>{job.title}</Text>
            )}
            {details.length > 0 && (
              <Text style={[styles.itemDetails, { color: ui.muted, textAlign }]}>
                {details.join(' · ')}
              </Text>
            )}
          </View>
        );
      }

      const amount = formatAmount(job.kind === 'JOB_SEEKER' ? job.minSalary : job.minPrice);
      const personal = [job.fullName, job.age ? `${job.age} سال` : undefined, job.city]
        .filter((value): value is string => Boolean(value));
      const background = [job.education, job.technicalCert].filter(
        (value): value is string => Boolean(value),
      );
      const amountLabel = job.kind === 'JOB_SEEKER' ? 'حداقل حقوق' : 'حداقل قیمت';

      return (
        <View key={`${job.id}-${index}`} style={[styles.item, { borderBottomColor: ui.border }]}>
          <View style={[styles.badgeRow, { flexDirection: rowDirection }]}>
            <View style={[styles.kindBadge, { backgroundColor: ui.accentSoft }]}>
              <Text style={[styles.kindBadgeText, { color: ui.accent }]}>{jobAdTitle(job)}</Text>
            </View>
          </View>
          {personal.length > 0 && (
            <Text style={[styles.itemTitle, { color: ui.text, textAlign }]}>
              {personal.join(' · ')}
            </Text>
          )}
          {background.length > 0 && (
            <Text style={[styles.itemDetails, { color: ui.muted, textAlign }]}>
              {background.join(' · ')}
            </Text>
          )}
          {!!job.workExperience && (
            <Text style={[styles.itemDetails, { color: ui.muted, textAlign }]}>
              سابقه شغلی: {job.workExperience}
            </Text>
          )}
          {!!amount && (
            <Text style={[styles.itemDetails, { color: ui.muted, textAlign }]}>
              {amountLabel}: {amount}
            </Text>
          )}
        </View>
      );
    });
  };

  const renderMyAds = () => {
    if (!userId || myAds.length === 0) return null;

    return (
      <View style={[styles.myAdsBlock, { borderTopColor: ui.border }]}>
        <Text style={[styles.listHeaderTitle, { color: ui.muted, textAlign }]}>
          آگهی های ارسالی من
        </Text>
        {myAds.map((ad) => {
          const status = ad.status ?? 'PENDING';
          const approved = status === 'APPROVED';
          const rejected = status === 'REJECTED';
          const personal = [ad.fullName, ad.age ? `${ad.age} سال` : undefined, ad.city].filter(
            (value): value is string => Boolean(value),
          );
          const amount = formatAmount(ad.kind === 'JOB_SEEKER' ? ad.minSalary : ad.minPrice);
          const amountLabel = ad.kind === 'JOB_SEEKER' ? 'حداقل حقوق' : 'حداقل قیمت';

          return (
            <View key={ad.id} style={[styles.item, { borderBottomColor: ui.border }]}>
              <View style={[styles.badgeRow, { flexDirection: rowDirection }]}>
                <View style={[styles.kindBadge, { backgroundColor: ui.surfaceAlt }]}>
                  <Text style={[styles.kindBadgeText, { color: ui.text }]}>{jobAdTitle(ad)}</Text>
                </View>
                <View
                  style={[
                    styles.kindBadge,
                    {
                      backgroundColor: approved
                        ? ui.accentSoft
                        : rejected
                          ? ui.dangerSoft
                          : 'rgba(245,163,0,0.16)',
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.kindBadgeText,
                      { color: approved ? ui.accent : rejected ? ui.danger : ui.volt },
                    ]}
                  >
                    {JOB_AD_STATUS_LABELS[status] ?? status}
                  </Text>
                </View>
              </View>
              {personal.length > 0 && (
                <Text style={[styles.itemTitle, { color: ui.text, textAlign }]}>
                  {personal.join(' · ')}
                </Text>
              )}
              {!!amount && (
                <Text style={[styles.itemDetails, { color: ui.muted, textAlign }]}>
                  {amountLabel}: {amount}
                </Text>
              )}
              {rejected && !!ad.reviewNote && (
                <Text style={[styles.itemDetails, { color: ui.danger, textAlign }]}>
                  یادداشت مدیر: {ad.reviewNote}
                </Text>
              )}
            </View>
          );
        })}
      </View>
    );
  };

  return (
    <View style={[styles.card, { backgroundColor: ui.surface, borderColor: ui.border }]}>
      <Text style={[styles.cardTitle, { color: ui.text, textAlign }]}>
        {MARKET_TEXTS.auctionsAndJobsTitle}
      </Text>

      <View style={styles.subBlock}>
        <Pressable
          onPress={() => setShowAuctionLinks((value) => !value)}
          accessibilityRole="button"
          accessibilityState={{ expanded: showAuctionLinks }}
          style={[styles.subBlockHeader, { flexDirection: rowDirection }]}
        >
          <Gavel size={18} color={ui.accent} />
          <Text style={[styles.subBlockTitle, { color: ui.accent, textAlign }]}>
            {MARKET_TEXTS.auctionsTitle}
          </Text>
          {showAuctionLinks ? (
            <ChevronUp size={16} color={ui.muted} />
          ) : (
            <ChevronDown size={16} color={ui.muted} />
          )}
        </Pressable>
        {showAuctionLinks && (
          <View style={[styles.linksBox, { backgroundColor: ui.surfaceAlt, borderColor: ui.border }]}>
            {AUCTION_LINKS.map((link) => (
              <Pressable
                key={link.url}
                onPress={() => void openLink(link.url)}
                accessibilityRole="link"
                accessibilityLabel={link.label}
                style={[styles.linkRow, { borderBottomColor: ui.border, flexDirection: rowDirection }]}
              >
                <ExternalLink size={14} color={ui.blue} />
                <Text style={[styles.linkLabel, { color: ui.blue, textAlign }]}>{link.label}</Text>
              </Pressable>
            ))}
            {!!linkError && (
              <Text style={[styles.linkError, { color: ui.danger, textAlign }]}>{linkError}</Text>
            )}
          </View>
        )}
        {renderItems(auctions, auctionsAvailable, MARKET_TEXTS.noAuctions, ui, textAlign)}
      </View>

      <View style={styles.subBlock}>
        <Pressable
          onPress={() => setShowJobActions((value) => !value)}
          accessibilityRole="button"
          accessibilityState={{ expanded: showJobActions }}
          style={[styles.subBlockHeader, { flexDirection: rowDirection }]}
        >
          <Briefcase size={18} color={ui.accent} />
          <Text style={[styles.subBlockTitle, { color: ui.accent, textAlign }]}>
            {MARKET_TEXTS.jobsTitle}
          </Text>
          {showJobActions ? (
            <ChevronUp size={16} color={ui.muted} />
          ) : (
            <ChevronDown size={16} color={ui.muted} />
          )}
        </Pressable>
        {showJobActions && (
          <View style={[styles.actionsRow, { flexDirection: rowDirection }]}>
            {JOB_AD_ACTIONS.map((action) => {
              const Icon = action.icon;
              return (
                <Pressable
                  key={action.kind}
                  onPress={() =>
                    router.push(`/job-ad?kind=${action.kind}` as Href)
                  }
                  accessibilityRole="button"
                  accessibilityLabel={action.label}
                  style={[styles.actionButton, { backgroundColor: ui.accentSoft, borderColor: ui.accent }]}
                >
                  <Icon size={16} color={ui.accent} />
                  <Text style={[styles.actionText, { color: ui.accent }]}>{action.label}</Text>
                </Pressable>
              );
            })}
          </View>
        )}
        {renderMyAds()}
        <View style={[styles.listHeader, { flexDirection: rowDirection }]}>
          <Text style={[styles.listHeaderTitle, { color: ui.muted, textAlign }]}>
            آگهی های تأییدشده
          </Text>
          <Pressable
            onPress={() => void refresh()}
            disabled={refreshing}
            accessibilityRole="button"
            accessibilityLabel="بروزرسانی آگهی های تأییدشده"
            style={[
              styles.refreshButton,
              { borderColor: ui.border, backgroundColor: ui.surfaceAlt },
              refreshing && styles.refreshDisabled,
            ]}
          >
            <RefreshCw size={12} color={ui.accent} />
            <Text style={[styles.refreshText, { color: ui.accent }]}>
              {refreshing ? 'در حال بروزرسانی...' : 'بروزرسانی'}
            </Text>
          </Pressable>
        </View>
        {renderJobs()}
      </View>
    </View>
  );
}

function renderItems(
  items: OpportunityItem[],
  available: boolean,
  emptyMessage: string,
  ui: ReturnType<typeof getUi>,
  textAlign: 'left' | 'right',
) {
  if (!available || items.length === 0) {
    return (
      <Text style={[styles.emptyText, { color: ui.muted, textAlign }]}>{emptyMessage}</Text>
    );
  }

  return items.map((item, index) => {
    const details = [item.organization, item.deadline].filter(
      (value): value is string => Boolean(value),
    );

    return (
      <View
        key={`${item.title ?? 'opportunity'}-${index}`}
        style={[styles.item, { borderBottomColor: ui.border }]}
      >
        {!!item.title && (
          <Text style={[styles.itemTitle, { color: ui.text, textAlign }]}>{item.title}</Text>
        )}
        {details.length > 0 && (
          <Text style={[styles.itemDetails, { color: ui.muted, textAlign }]}>
            {details.join(' · ')}
          </Text>
        )}
      </View>
    );
  });
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: 22,
    padding: 16,
    marginBottom: 14,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  subBlock: {
    marginTop: 14,
  },
  subBlockHeader: {
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
    paddingVertical: 4,
  },
  subBlockTitle: {
    flex: 1,
    fontSize: 13,
    fontWeight: '700',
  },
  linksBox: {
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    marginBottom: 8,
  },
  linkRow: {
    alignItems: 'center',
    gap: 8,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  linkLabel: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
  },
  linkError: {
    fontSize: 11,
    paddingVertical: 8,
  },
  actionsRow: {
    gap: 8,
    marginBottom: 8,
  },
  actionButton: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 8,
    minHeight: 64,
  },
  actionText: {
    fontSize: 11.5,
    fontWeight: '800',
    textAlign: 'center',
  },
  badgeRow: {
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 6,
    marginBottom: 4,
  },
  listHeader: {
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
    marginTop: 6,
    marginBottom: 4,
  },
  listHeaderTitle: {
    flex: 1,
    fontSize: 11,
    fontWeight: '700',
  },
  refreshButton: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 5,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },
  refreshDisabled: {
    opacity: 0.6,
  },
  refreshText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  myAdsBlock: {
    borderTopWidth: StyleSheet.hairlineWidth,
    marginTop: 10,
    paddingTop: 8,
    marginBottom: 8,
  },
  kindBadge: {
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  kindBadgeText: {
    fontSize: 10,
    fontWeight: '800',
  },
  item: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingVertical: 9,
  },
  itemTitle: {
    fontSize: 12,
    fontWeight: '700',
  },
  itemDetails: {
    fontSize: 10,
    marginTop: 4,
  },
  emptyText: {
    fontSize: 11,
    lineHeight: 19,
    paddingVertical: 6,
  },
});
