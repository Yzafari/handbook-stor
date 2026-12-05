import React, { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { Briefcase, Gavel } from 'lucide-react-native';
import { StyleSheet, Text, View } from 'react-native';
import {
  listPublicAuctions,
  listPublicJobs,
} from '../../../core/network/market';
import { getUi } from '../../../core/theme/gridhandUi';
import { useDesignTokens } from '../../../core/theme/useDesignTokens';
import { MARKET_TEXTS } from '../../market/texts';

type OpportunityItem = {
  title?: string;
  organization?: string;
  company?: string;
  deadline?: string;
};

function readStringField(
  item: unknown,
  field: 'title' | 'organization' | 'company' | 'deadline',
): string | undefined {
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
    company: readStringField(item, 'company'),
    deadline: readStringField(item, 'deadline'),
  };
}

export function HomeOpportunitiesSection() {
  const { isDark, textAlign, rowDirection } = useDesignTokens();
  const ui = getUi(isDark);
  const [auctions, setAuctions] = useState<OpportunityItem[]>([]);
  const [jobs, setJobs] = useState<OpportunityItem[]>([]);
  const [auctionsAvailable, setAuctionsAvailable] = useState(false);
  const [jobsAvailable, setJobsAvailable] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let cancelled = false;

      void Promise.allSettled([listPublicAuctions(3), listPublicJobs(3)]).then(
        ([auctionResult, jobResult]) => {
          if (cancelled) return;

          if (auctionResult.status === 'fulfilled') {
            const result = auctionResult.value;
            setAuctionsAvailable(result.available && result.items.length > 0);
            setAuctions(
              result.available
                ? result.items.slice(0, 3).map(toOpportunityItem)
                : [],
            );
          } else {
            setAuctionsAvailable(false);
            setAuctions([]);
          }

          if (jobResult.status === 'fulfilled') {
            const result = jobResult.value;
            setJobsAvailable(result.available && result.items.length > 0);
            setJobs(
              result.available
                ? result.items.slice(0, 3).map(toOpportunityItem)
                : [],
            );
          } else {
            setJobsAvailable(false);
            setJobs([]);
          }
        },
      );

      return () => {
        cancelled = true;
      };
    }, []),
  );

  const renderItems = (
    items: OpportunityItem[],
    available: boolean,
    emptyMessage: string,
  ) => {
    if (!available || items.length === 0) {
      return (
        <Text style={[styles.emptyText, { color: ui.muted, textAlign }]}>
          {emptyMessage}
        </Text>
      );
    }

    return items.map((item, index) => {
      const organization = item.organization || item.company;
      const details = [organization, item.deadline].filter(
        (value): value is string => Boolean(value),
      );

      return (
        <View
          key={`${item.title ?? 'opportunity'}-${index}`}
          style={[styles.item, { borderBottomColor: ui.border }]}
        >
          {!!item.title && (
            <Text style={[styles.itemTitle, { color: ui.text, textAlign }]}>
              {item.title}
            </Text>
          )}
          {details.length > 0 && (
            <Text style={[styles.itemDetails, { color: ui.muted, textAlign }]}>
              {details.join(' · ')}
            </Text>
          )}
        </View>
      );
    });
  };

  return (
    <View
      style={[
        styles.card,
        { backgroundColor: ui.surface, borderColor: ui.border },
      ]}
    >
      <Text style={[styles.cardTitle, { color: ui.text, textAlign }]}>
        {MARKET_TEXTS.auctionsAndJobsTitle}
      </Text>

      <View style={styles.subBlock}>
        <View style={[styles.subBlockHeader, { flexDirection: rowDirection }]}>
          <Gavel size={18} color={ui.accent} />
          <Text style={[styles.subBlockTitle, { color: ui.text, textAlign }]}>
            {MARKET_TEXTS.auctionsTitle}
          </Text>
        </View>
        {renderItems(auctions, auctionsAvailable, MARKET_TEXTS.noAuctions)}
      </View>

      <View style={styles.subBlock}>
        <View style={[styles.subBlockHeader, { flexDirection: rowDirection }]}>
          <Briefcase size={18} color={ui.accent} />
          <Text style={[styles.subBlockTitle, { color: ui.text, textAlign }]}>
            {MARKET_TEXTS.jobsTitle}
          </Text>
        </View>
        {renderItems(jobs, jobsAvailable, MARKET_TEXTS.noJobs)}
      </View>
    </View>
  );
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
  },
  subBlockTitle: {
    fontSize: 13,
    fontWeight: '700',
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
