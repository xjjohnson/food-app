import { RoleGate } from '../../components/RoleGate';
import { SignedIn } from '../../components/SignedIn';
import { MakeBatchesScreen } from '../../screens/MakePages';

export default function MakeBatches() {
  return (
    <SignedIn>
      <RoleGate need="production">
        <MakeBatchesScreen />
      </RoleGate>
    </SignedIn>
  );
}
