import { Component, type ReactNode } from 'react';
import { StyleSheet, Text } from 'react-native';

import { colors, fontSize } from '../../theme';

interface State {
  erreur: boolean;
}

/**
 * Keeps a chart that fails (a dev client not yet rebuilt with the chart's
 * native modules, an unexpected value) from taking the whole screen down:
 * the chart's place says so, the numbers around it stay.
 */
export class ChartBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { erreur: false };

  static getDerivedStateFromError(): State {
    return { erreur: true };
  }

  componentDidCatch(error: unknown) {
    console.warn('Graphique indisponible', error);
  }

  render() {
    if (this.state.erreur) {
      return (
        <Text style={styles.message} accessibilityRole="alert">
          Graphique indisponible. Les montants restent dans le tableau.
        </Text>
      );
    }
    return this.props.children;
  }
}

const styles = StyleSheet.create({
  message: { fontSize: fontSize.label, color: colors.textMuted, lineHeight: 21 },
});
