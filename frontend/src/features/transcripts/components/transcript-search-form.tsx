import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

type Props = {
  initialQuery: string;
  isSearching: boolean;
  onSearch: (query: string) => void;
  placeholder?: string;
};

/** Submit-based (not per-keystroke) so we only spend an embedding call per real search. */
export function SearchForm({ initialQuery, isSearching, onSearch, placeholder }: Props) {
  const [value, setValue] = useState(initialQuery);

  function submit(event: FormEvent) {
    event.preventDefault();
    onSearch(value.trim());
  }

  return (
    <form role="search" onSubmit={submit} className="flex items-end gap-2">
      <div className="flex-1">
        <Input
          type="search"
          aria-label="Search query"
          placeholder={placeholder ?? 'Search by meaning, e.g. "what did they say about price?"'}
          value={value}
          maxLength={200}
          onChange={(event) => {
            setValue(event.target.value);
            if (event.target.value === '') onSearch('');
          }}
        />
      </div>
      <Button type="submit" isLoading={isSearching} disabled={!value.trim()}>
        Search
      </Button>
    </form>
  );
}
