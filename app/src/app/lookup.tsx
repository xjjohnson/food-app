import { RoleGate } from '../components/RoleGate';
import { SignedIn } from '../components/SignedIn';
import { LookupScreen } from '../screens/LookupScreen';

export default function Lookup() {
  return (
    <SignedIn>
      <RoleGate need={['production', 'inventory']}>
        <LookupScreen />
      </RoleGate>
    </SignedIn>
  );
}
