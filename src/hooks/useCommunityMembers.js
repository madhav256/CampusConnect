/**
 * Milestone 19 — Unit 19.4: Community Client Services & Hook Layer
 *
 * Hook to retrieve community member roster and user membership state.
 */

import { useEffect, useState, useCallback } from "react";
import { useAuth } from "./useAuth.js";
import { useCommunityMemberProfiles } from "./useCommunityMemberProfiles.js";
import {
  getCommunityMembers,
  subscribeToCommunityMembers,
  subscribeToCommunityMembership,
  joinCommunity,
  leaveCommunity,
  updateCommunityMemberRole,
  updateCommunityMemberStatus,
} from "../services/communityMemberService.js";
import {
  COMMUNITY_MEMBER_ROLES,
  COMMUNITY_MEMBER_STATUSES,
} from "../constants.js";

/**
 * Hook providing real-time access to a community's members and a user's membership.
 *
 * @param {string|null} communityId
 * @param {string} [explicitUserId] - Optional user ID; defaults to authenticated user's UID
 * @param {{hydrateProfiles?: boolean}} [options] - Opt in for visible roster presentation.
 * @returns {{
 *   members: Array<object>,
 *   membership: object|null,
 *   isMember: boolean,
 *   isModerator: boolean,
 *   isAdmin: boolean,
 *   isLoading: boolean,
 *   error: string|null,
 *   rosterError: string|null,
 *   retryRoster: () => void,
 *   join: (campusId: string) => Promise<object>,
 *   leave: () => Promise<void>,
 *   updateRole: (targetUserId: string, newRole: string) => Promise<void>,
 *   updateStatus: (targetUserId: string, newStatus: string) => Promise<void>,
 *   refetch: () => Promise<void>,
 * }}
 */
export function useCommunityMembers(communityId, explicitUserId, { hydrateProfiles = false } = {}) {
  const { user: authUser } = useAuth();
  const currentUid = explicitUserId || authUser?.uid || null;

  const [members, setMembers] = useState([]);
  const [membership, setMembership] = useState(null);
  const [isLoading, setIsLoading] = useState(Boolean(communityId));
  const [error, setError] = useState(null);
  const [rosterError, setRosterError] = useState(null);
  const [rosterGeneration, setRosterGeneration] = useState(0);
  const campusId = authUser?.campusId || null;

  const [prevCommunityId, setPrevCommunityId] = useState(communityId);
  const [prevUserId, setPrevUserId] = useState(currentUid);
  const [prevCampusId, setPrevCampusId] = useState(campusId);
  if (communityId !== prevCommunityId || currentUid !== prevUserId || campusId !== prevCampusId) {
    setPrevCommunityId(communityId);
    setPrevUserId(currentUid);
    setPrevCampusId(campusId);
    setRosterError(null);
    setMembers([]);
    setMembership(null);
    setIsLoading(Boolean(communityId));
    setError(null);
  }

  const isMember =
    membership?.status === COMMUNITY_MEMBER_STATUSES.ACTIVE;
  const isAdmin =
    isMember && membership?.role === COMMUNITY_MEMBER_ROLES.ADMIN;
  const isModerator =
    isMember &&
    (membership?.role === COMMUNITY_MEMBER_ROLES.MODERATOR ||
      membership?.role === COMMUNITY_MEMBER_ROLES.ADMIN);

  const refetch = useCallback(async () => {
    if (!communityId) {
      setMembers([]);
      setMembership(null);
      setIsLoading(false);
      return;
    }

    try {
      setIsLoading(true);
      setError(null);
      const memberList = await getCommunityMembers(communityId);
      setMembers(memberList || []);
    } catch (err) {
      setError(err?.message || "Failed to load community members.");
    } finally {
      setIsLoading(false);
    }
  }, [communityId]);

  const handleJoin = useCallback(
    async (campusId) => {
      if (!communityId || !currentUid || !campusId) {
        throw new Error("Missing parameters for joining community.");
      }
      try {
        setError(null);
        const newDoc = await joinCommunity(communityId, currentUid, campusId);
        setMembership(newDoc);
        return newDoc;
      } catch (err) {
        setError(err?.message || "Failed to join community.");
        throw err;
      }
    },
    [communityId, currentUid]
  );

  const handleLeave = useCallback(async () => {
    if (!communityId || !currentUid) {
      throw new Error("Missing parameters for leaving community.");
    }
    try {
      setError(null);
      await leaveCommunity(communityId, currentUid);
      setMembership(null);
    } catch (err) {
      setError(err?.message || "Failed to leave community.");
      throw err;
    }
  }, [communityId, currentUid]);

  const handleUpdateRole = useCallback(
    async (targetUserId, newRole) => {
      if (!communityId || !targetUserId || !newRole) {
        throw new Error("Missing parameters for updating member role.");
      }
      try {
        setError(null);
        await updateCommunityMemberRole(communityId, targetUserId, newRole);
      } catch (err) {
        setError(err?.message || "Failed to update member role.");
        throw err;
      }
    },
    [communityId]
  );

  const handleUpdateStatus = useCallback(
    async (targetUserId, newStatus) => {
      if (!communityId || !targetUserId || !newStatus) {
        throw new Error("Missing parameters for updating member status.");
      }
      try {
        setError(null);
        await updateCommunityMemberStatus(communityId, targetUserId, newStatus);
      } catch (err) {
        setError(err?.message || "Failed to update member status.");
        throw err;
      }
    },
    [communityId]
  );

  const retryRoster = useCallback(() => {
    setIsLoading(Boolean(communityId));
    setRosterError(null);
    setError(null);
    setRosterGeneration((previous) => previous + 1);
  }, [communityId]);

  useEffect(() => {
    if (!communityId) {
      return;
    }

    let active = true;
    const unsubMembers = subscribeToCommunityMembers(
      communityId,
      (items) => {
        if (!active) return;
        setMembers(items || []);
        setRosterError(null);
        setIsLoading(false);
      },
      (err) => {
        if (!active) return;
        setMembers([]);
        setRosterError("Failed to load community members.");
        setError(err?.message || "Failed to subscribe to members.");
        setIsLoading(false);
      }
    );

    return () => {
      active = false;
      if (typeof unsubMembers === "function") unsubMembers();
    };
  }, [communityId, currentUid, campusId, rosterGeneration]);

  useEffect(() => {
    if (!communityId || !currentUid) return;
    let active = true;
    const unsubMembership = subscribeToCommunityMembership(
      communityId,
      currentUid,
      (mem) => {
        if (active) setMembership(mem);
      },
      (err) => {
        if (!active) return;
        setMembership(null);
        setError(err?.message || "Failed to subscribe to membership.");
      }
    );

    return () => {
      active = false;
      if (typeof unsubMembership === "function") unsubMembership();
    };
  }, [communityId, currentUid, campusId]);

  const profileScope = hydrateProfiles && communityId && currentUid
    ? JSON.stringify([authUser?.uid, authUser?.campusId, currentUid, communityId])
    : null;
  const visibleMembers = useCommunityMemberProfiles(members, profileScope, isModerator);

  return {
    members: visibleMembers,
    membership,
    isMember,
    isModerator,
    isAdmin,
    isLoading,
    rosterError,
    retryRoster,
    error,
    join: handleJoin,
    leave: handleLeave,
    updateRole: handleUpdateRole,
    updateStatus: handleUpdateStatus,
    refetch,
  };
}
