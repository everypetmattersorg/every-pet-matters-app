import { QueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

export const queryClientInstance = new QueryClient({
	defaultOptions: {
		queries: {
			refetchOnWindowFocus: false,
			retry: 1,
		},
		// Forms that show their own error replace this
		mutations: {
			onError: (err) => {
				console.error(err);
				toast.error('That could not be saved. Please try again.');
			},
		},
	},
});
