import { ReactNode } from 'react';
import { canSee, type RoleId } from '../lib/roles';
import { useRoles } from '../lib/useRoles';
import { Body, Screen } from './ui';

/** A screen for one role, or any of a few (the owner always passes). Anyone else who gets here by its address sees this note. */
export function RoleGate({ need, children }: { need: RoleId | RoleId[]; children: ReactNode }) {
  const { roles } = useRoles();
  if (!([] as RoleId[]).concat(need).some((r) => canSee(roles, r)))
    return (
      <Screen title="Not here" testID="not-your-role">
        <Body>This screen isn’t part of your role.</Body>
      </Screen>
    );
  return <>{children}</>;
}
